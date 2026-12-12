let services = [];
let selectedServiceId = "WDF";
const cart = [];

const serviceCardsEl = document.getElementById("serviceCards");
const serviceSelectEl = document.getElementById("serviceSelect");
const weightInputEl = document.getElementById("weightInput");
const pickupDateEl = document.getElementById("pickupDate");
const bookingFormEl = document.getElementById("bookingForm");
const addToCartButton = document.getElementById("addToCartButton");
const cartItemsEl = document.getElementById("cartItems");
const cartCountEl = document.getElementById("cartCount");
const cartTotalsEl = document.getElementById("cartTotals");
const confirmButton = bookingFormEl.querySelector('button[type="submit"]');

const emptyReceiptEl = document.getElementById("emptyReceipt");
const receiptBodyEl = document.getElementById("receiptBody");
const cobolStatusEl = document.getElementById("cobolStatus");
const receiptMetaEl = document.getElementById("receiptMeta");
const receiptLinesEl = document.getElementById("receiptLines");

const today = new Date();
const todayIso = [
  today.getFullYear(),
  String(today.getMonth() + 1).padStart(2, "0"),
  String(today.getDate()).padStart(2, "0")
].join("-");
pickupDateEl.min = todayIso;
pickupDateEl.value = todayIso;

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function formatPeso(value) {
  return `₱${Number(value).toFixed(2)}`;
}

function initScrollReveal() {
  if (!("IntersectionObserver" in window)) {
    document.querySelectorAll(".reveal").forEach((el) => el.classList.add("visible"));
    return;
  }

  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          entry.target.classList.add("visible");
          observer.unobserve(entry.target);
        }
      });
    },
    { threshold: 0.12 }
  );
  document.querySelectorAll(".reveal").forEach((el) => observer.observe(el));
}

async function loadServices() {
  try {
    const res = await fetch("/api/services");
    if (!res.ok) throw new Error("Could not load laundry services.");
    services = await res.json();
    renderServices();
  } catch (error) {
    serviceCardsEl.innerHTML =
      '<p class="service-load-error">Unable to load services. Please refresh the page.</p>';
  }
}

function renderServices() {
  serviceCardsEl.innerHTML = "";
  serviceSelectEl.innerHTML = "";

  services.forEach((svc) => {
    const card = document.createElement("div");
    card.className = "service-card" + (svc.id === selectedServiceId ? " active" : "");
    card.innerHTML = `
      <div class="service-top">
        <span class="service-price">${formatPeso(svc.ratePerKg)} / kg</span>
      </div>
      <h3>${escapeHtml(svc.name)}</h3>
      <p>${escapeHtml(svc.desc)}</p>
      <div class="service-time">⏱ Turnaround: ${escapeHtml(svc.turnaround)}</div>
    `;
    card.addEventListener("click", () => {
      selectedServiceId = svc.id;
      serviceSelectEl.value = svc.id;
      renderServices();
      document.getElementById("booking").scrollIntoView({ behavior: "smooth" });
    });
    serviceCardsEl.appendChild(card);

    const option = document.createElement("option");
    option.value = svc.id;
    option.textContent = `${svc.name} — ${formatPeso(svc.ratePerKg)}/kg`;
    option.selected = svc.id === selectedServiceId;
    serviceSelectEl.appendChild(option);
  });
}

function calculateCartTotals() {
  const items = cart.map((item) => {
    const service = services.find((svc) => svc.id === item.serviceId);
    const baseCharge = item.weightKg * Number(service.ratePerKg);
    const bulkDiscount = item.weightKg >= 8
      ? Math.floor((baseCharge * 0.05 + Number.EPSILON) * 100) / 100
      : 0;
    return {
      ...item,
      serviceName: service.name,
      baseCharge,
      bulkDiscount,
      subtotal: baseCharge - bulkDiscount
    };
  });

  const baseCharge = items.reduce((total, item) => total + item.baseCharge, 0);
  const bulkDiscount = items.reduce((total, item) => total + item.bulkDiscount, 0);
  const detergent = document.getElementById("detergentCheck").checked;
  const rush = document.getElementById("rushCheck").checked;
  const serviceMethod = bookingFormEl.querySelector('input[name="serviceMethod"]:checked').value;
  const addonsTotal =
    (detergent ? 15 : 0) +
    (rush ? 25 : 0) +
    (serviceMethod === "delivery" ? 80 : 0);

  return {
    items,
    baseCharge,
    bulkDiscount,
    addonsTotal,
    totalSavings: bulkDiscount,
    grandTotal: baseCharge - bulkDiscount + addonsTotal,
    detergent,
    rush,
    serviceMethod
  };
}

function renderCart() {
  const itemCount = cart.length;
  cartCountEl.textContent = `${itemCount} ${itemCount === 1 ? "service" : "services"}`;
  confirmButton.disabled = itemCount === 0;

  if (itemCount === 0) {
    cartItemsEl.innerHTML =
      '<p class="cart-empty">Your cart is empty. Add a laundry service to get started.</p>';
    cartTotalsEl.hidden = true;
    cartTotalsEl.innerHTML = "";
    return;
  }

  const totals = calculateCartTotals();
  cartItemsEl.innerHTML = totals.items.map((item, index) => `
    <div class="cart-item">
      <div>
        <strong>${escapeHtml(item.serviceName)}</strong>
        <small>${item.weightKg} kg · ${formatPeso(Number(services.find((svc) => svc.id === item.serviceId).ratePerKg))}/kg</small>
      </div>
      <div class="cart-item-actions">
        <strong>${formatPeso(item.baseCharge)}</strong>
        <button type="button" class="cart-remove" data-remove-index="${index}" aria-label="Remove ${escapeHtml(item.serviceName)} from cart">Remove</button>
      </div>
    </div>
  `).join("");

  cartItemsEl.querySelectorAll("[data-remove-index]").forEach((button) => {
    button.addEventListener("click", () => {
      cart.splice(Number(button.dataset.removeIndex), 1);
      renderCart();
    });
  });

  cartTotalsEl.innerHTML = `
    <div class="cart-total-row"><span>Services</span><span>${formatPeso(totals.baseCharge)}</span></div>
    ${totals.bulkDiscount ? `<div class="cart-total-row savings"><span>Bulk discount</span><span>−${formatPeso(totals.bulkDiscount)}</span></div>` : ""}
    ${totals.detergent ? '<div class="cart-total-row"><span>Detergent & Fabcon</span><span>₱15.00</span></div>' : ""}
    ${totals.rush ? '<div class="cart-total-row"><span>Same-Day Rush</span><span>₱25.00</span></div>' : ""}
    ${totals.serviceMethod === "delivery" ? '<div class="cart-total-row"><span>Pickup & Delivery</span><span>₱80.00</span></div>' : ""}
    <div class="cart-total-row cart-grand-total"><span>Estimated Total</span><strong>${formatPeso(totals.grandTotal)}</strong></div>
  `;
  cartTotalsEl.hidden = false;
}

serviceSelectEl.addEventListener("change", (event) => {
  selectedServiceId = event.target.value;
  renderServices();
});

document.querySelectorAll(".kg-chip").forEach((chip) => {
  chip.addEventListener("click", () => {
    weightInputEl.value = chip.dataset.kg;
  });
});

const addressFieldEl = document.getElementById("addressField");
const addressInputEl = document.getElementById("address");
document.querySelectorAll('input[name="serviceMethod"]').forEach((input) => {
  input.addEventListener("change", () => {
    const isDelivery = input.checked && input.value === "delivery";
    addressFieldEl.hidden = !isDelivery;
    addressInputEl.required = isDelivery;
    if (!isDelivery) addressInputEl.value = "";
    renderCart();
  });
});

addToCartButton.addEventListener("click", () => {
  if (!weightInputEl.reportValidity()) return;

  cart.push({
    serviceId: serviceSelectEl.value,
    weightKg: Number(weightInputEl.value)
  });
  renderCart();
  cartItemsEl.lastElementChild?.scrollIntoView({ behavior: "smooth", block: "nearest" });
});

document.getElementById("detergentCheck").addEventListener("change", renderCart);
document.getElementById("rushCheck").addEventListener("change", renderCart);

bookingFormEl.addEventListener("submit", async (event) => {
  event.preventDefault();
  if (cart.length === 0) return;

  const submitButtonText = confirmButton.textContent;
  confirmButton.disabled = true;
  confirmButton.textContent = "Confirming...";

  const serviceMethod = bookingFormEl.querySelector('input[name="serviceMethod"]:checked').value;
  const payload = {
    customerName: document.getElementById("customerName").value,
    contactNumber: document.getElementById("contactNumber").value,
    pickupDate: pickupDateEl.value,
    timeSlot: document.getElementById("timeSlot").value,
    address: addressInputEl.value,
    serviceMethod,
    detergent: document.getElementById("detergentCheck").checked,
    rush: document.getElementById("rushCheck").checked,
    items: cart.map(({ serviceId, weightKg }) => ({ serviceId, weightKg }))
  };

  try {
    const res = await fetch("/api/book", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload)
    });
    const data = await res.json();
    emptyReceiptEl.hidden = true;
    receiptBodyEl.hidden = false;

    if (!res.ok) {
      cobolStatusEl.className = "cobol-status err";
      cobolStatusEl.textContent = data.error || "Booking validation error.";
      receiptMetaEl.textContent = "";
      receiptLinesEl.textContent = "";
      return;
    }

    const result = data.result;
    const customer = data.customer;
    cobolStatusEl.className = "cobol-status ok";
    cobolStatusEl.textContent = "Booking confirmed";
    receiptMetaEl.innerHTML = `
      <div><strong>Booking Ref:</strong> ${escapeHtml(data.bookingRef)}</div>
      <div><strong>Customer:</strong> ${escapeHtml(customer.customerName)} (${escapeHtml(customer.contactNumber)})</div>
      <div><strong>Schedule:</strong> ${escapeHtml(customer.pickupDate)} • ${escapeHtml(customer.timeSlot)}</div>
      ${customer.address ? `<div><strong>Address:</strong> ${escapeHtml(customer.address)}</div>` : ""}
      <div><strong>Service Option:</strong> ${escapeHtml(customer.serviceMethodLabel)}</div>
    `;

    receiptLinesEl.innerHTML = `
      ${data.items.map((item) => `
        <div class="receipt-row">
          <span>${escapeHtml(item.serviceName)} (${item.weightKg} kg)</span>
          <span>${formatPeso(item.baseCharge)}</span>
        </div>
      `).join("")}
      <div class="receipt-row">
        <span>Add-Ons & Delivery</span>
        <span>+${formatPeso(result.addonsTotal)}</span>
      </div>
      ${result.bulkDiscount ? `<div class="receipt-row discount"><span>Bulk Discount</span><span>−${formatPeso(result.bulkDiscount)}</span></div>` : ""}
      <div class="receipt-row grand">
        <span>TOTAL PAYABLE</span>
        <span>${formatPeso(result.grandTotal)}</span>
      </div>
    `;
  } catch (error) {
    emptyReceiptEl.hidden = true;
    receiptBodyEl.hidden = false;
    cobolStatusEl.className = "cobol-status err";
    cobolStatusEl.textContent = "Unable to reach the booking server. Please try again.";
    receiptMetaEl.textContent = "";
    receiptLinesEl.textContent = "";
  } finally {
    confirmButton.disabled = cart.length === 0;
    confirmButton.textContent = submitButtonText;
  }
});

initScrollReveal();
renderCart();
loadServices();
