const express = require("express");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");
const { spawnSync } = require("child_process");

const app = express();
const PORT = process.env.PORT || 3000;

const serverDir = __dirname;
const projectDir = path.resolve(serverDir, "..");
const publicDir = path.join(projectDir, "public");
const productsFile = path.join(serverDir, "products.json");
const cobolSource = path.join(projectDir, "cobol", "billing.cob");
const cobolExecutable = path.join(projectDir, "cobol", "billing");

app.use(express.json({ limit: "100kb" }));

function compileCobol() {
  if (!fs.existsSync(cobolSource)) {
    throw new Error(`COBOL source not found: ${cobolSource}`);
  }

  let executableIsStale = !fs.existsSync(cobolExecutable);
  if (!executableIsStale) {
    executableIsStale =
      fs.statSync(cobolSource).mtimeMs > fs.statSync(cobolExecutable).mtimeMs;
  }

  if (executableIsStale) {
    const compile = spawnSync(
      "cobc",
      ["-x", "-o", cobolExecutable, cobolSource],
      { encoding: "utf8", timeout: 30000 }
    );

    if (compile.error || compile.status !== 0) {
      throw new Error(
        `Unable to compile COBOL: ${compile.stderr || compile.error?.message || "unknown error"}`
      );
    }
  }
}

function loadProducts() {
  return JSON.parse(fs.readFileSync(productsFile, "utf8"));
}

function parseCobolOutput(output) {
  const fields = {};
  const tokens = output.trim().split("|");

  for (let index = 0; index < tokens.length - 1; index += 2) {
    fields[tokens[index]] = tokens[index + 1];
  }

  return {
    status: fields.STATUS || "99",
    message: fields.MSG || "COBOL billing failed.",
    baseCharge: Number(fields.BASE || 0),
    bulkDiscount: Number(fields.BULK || 0),
    addonsTotal: Number(fields.ADDONS || 0),
    promoDiscount: Number(fields.PROMO || 0),
    promoNote: fields.PNOTE || "NO PROMO APPLIED",
    totalSavings: Number(fields.SAVINGS || 0),
    grandTotal: Number(fields.TOTAL || 0)
  };
}

function isValidIsoDate(value) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;

  const [year, month, day] = value.split("-").map(Number);
  const date = new Date(year, month - 1, day);
  return (
    date.getFullYear() === year &&
    date.getMonth() === month - 1 &&
    date.getDate() === day
  );
}

compileCobol();
const services = loadProducts();

app.get("/api/services", (_request, response) => {
  response.json(services);
});

app.post("/api/book", (request, response) => {
  const body = request.body || {};
  const customerName = String(body.customerName || "").trim();
  const contactNumber = String(body.contactNumber || "").trim();
  const pickupDate = String(body.pickupDate || "").trim();
  const timeSlot = String(body.timeSlot || "").trim();
  const address = String(body.address || "").trim();
  const serviceMethod = String(body.serviceMethod || "").trim().toLowerCase();
  const serviceMethodLabels = {
    pickup: "Schedule Pickup",
    dropoff: "Drop Off",
    delivery: "Pickup & Delivery"
  };

  if (!customerName || !contactNumber) {
    return response.status(400).json({ error: "Customer name and mobile number are required." });
  }
  if (!isValidIsoDate(pickupDate)) {
    return response.status(400).json({ error: "A valid service date is required." });
  }

  const today = new Date();
  const todayIso = [
    today.getFullYear(),
    String(today.getMonth() + 1).padStart(2, "0"),
    String(today.getDate()).padStart(2, "0")
  ].join("-");
  if (pickupDate < todayIso) {
    return response.status(400).json({ error: "Service date cannot be in the past." });
  }
  if (!["pickup", "dropoff", "delivery"].includes(serviceMethod)) {
    return response.status(400).json({ error: "Please select a valid service option." });
  }
  if (serviceMethod === "delivery" && !address) {
    return response.status(400).json({ error: "Delivery address is required." });
  }
  if (!Array.isArray(body.items) || body.items.length === 0) {
    return response.status(400).json({ error: "Add at least one laundry service to your cart." });
  }
  if (body.items.length > 100) {
    return response.status(400).json({ error: "A booking can include up to 100 cart items." });
  }

  const orderItems = [];
  for (const item of body.items) {
    const service = services.find((entry) => entry.id === item?.serviceId);
    const weightKg = Number(item?.weightKg);
    if (!service) {
      return response.status(400).json({ error: "A cart item has an invalid laundry service." });
    }
    if (!Number.isFinite(weightKg) || weightKg < 1 || weightKg > 100) {
      return response.status(400).json({ error: "Each service weight must be from 1 kg to 100 kg." });
    }
    orderItems.push({ service, weightKg });
  }

  const billedItems = [];
  for (const [index, item] of orderItems.entries()) {
    const firstItem = index === 0;
    const cobolInput = [
      item.service.id,
      item.service.ratePerKg.toFixed(2),
      item.weightKg.toFixed(2),
      firstItem && body.detergent ? "Y" : "N",
      firstItem && body.rush ? "Y" : "N",
      firstItem && serviceMethod === "delivery" ? "Y" : "N",
      "NONE"
    ].join("|");

    const cobolRun = spawnSync(cobolExecutable, [], {
      input: cobolInput,
      encoding: "utf8",
      timeout: 10000,
      maxBuffer: 1024 * 1024
    });

    if (cobolRun.error || cobolRun.status !== 0) {
      return response.status(500).json({
        error: "COBOL billing engine could not process the booking.",
        details: cobolRun.stderr || cobolRun.error?.message
      });
    }

    const result = parseCobolOutput(cobolRun.stdout);
    if (result.status !== "00") {
      return response.status(400).json({ error: result.message });
    }

    billedItems.push({
      serviceId: item.service.id,
      serviceName: item.service.name,
      weightKg: item.weightKg,
      baseCharge: result.baseCharge,
      bulkDiscount: result.bulkDiscount,
      subtotal: result.baseCharge - result.bulkDiscount,
      addonsTotal: result.addonsTotal,
      grandTotal: result.grandTotal
    });
  }

  const result = {
    status: "00",
    message: "BOOKING CONFIRMED",
    baseCharge: billedItems.reduce((sum, item) => sum + item.baseCharge, 0),
    bulkDiscount: billedItems.reduce((sum, item) => sum + item.bulkDiscount, 0),
    addonsTotal: billedItems.reduce((sum, item) => sum + item.addonsTotal, 0),
    promoDiscount: 0,
    promoNote: "NO PROMO CODE",
    totalSavings: billedItems.reduce((sum, item) => sum + item.bulkDiscount, 0),
    grandTotal: billedItems.reduce((sum, item) => sum + item.grandTotal, 0)
  };

  return response.json({
    bookingRef: `TF-${crypto.randomBytes(4).toString("hex").toUpperCase()}`,
    customer: {
      customerName,
      contactNumber,
      pickupDate,
      timeSlot,
      address,
      serviceMethodLabel: serviceMethodLabels[serviceMethod]
    },
    items: billedItems,
    result
  });
});

app.use(express.static(publicDir));

app.listen(PORT, "0.0.0.0", () => {
  console.log(`Tide & Fold server listening on http://0.0.0.0:${PORT}`);
});
