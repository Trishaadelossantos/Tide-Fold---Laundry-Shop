IDENTIFICATION DIVISION.
       PROGRAM-ID. BILLING.

       ENVIRONMENT DIVISION.
       INPUT-OUTPUT SECTION.
       FILE-CONTROL.

       DATA DIVISION.
       WORKING-STORAGE SECTION.
       01  RAW-INPUT             PIC X(1000).
       01  PTR                   PIC 9(4) VALUE 1.

       01  IN-SVC-CODE           PIC X(10).
       01  IN-RATE-STR           PIC X(10).
       01  IN-KG-STR             PIC X(10).
       01  IN-DETERGENT          PIC X(1).
       01  IN-RUSH               PIC X(1).
       01  IN-DELIVERY           PIC X(1).
       01  IN-PROMO              PIC X(15).

       01  SVC-RATE              PIC 9(7)V99 VALUE 0.
       01  LOAD-KG               PIC 9(5)V99 VALUE 0.

       01  BASE-CHARGE           PIC 9(9)V99 VALUE 0.
       01  BULK-DISCOUNT         PIC 9(9)V99 VALUE 0.
       01  ADDON-DETERGENT       PIC 9(7)V99 VALUE 0.
       01  ADDON-RUSH            PIC 9(7)V99 VALUE 0.
       01  ADDON-DELIVERY        PIC 9(7)V99 VALUE 0.
       01  ADDONS-TOTAL          PIC 9(9)V99 VALUE 0.

       01  NET-BEFORE-PROMO      PIC 9(9)V99 VALUE 0.
       01  PROMO-DISCOUNT        PIC 9(9)V99 VALUE 0.
       01  PROMO-NOTE            PIC X(50) VALUE "NO PROMO APPLIED".
       01  GRAND-TOTAL           PIC 9(9)V99 VALUE 0.
       01  TOTAL-SAVINGS         PIC 9(9)V99 VALUE 0.

       01  STATUS-CODE           PIC X(2) VALUE "00".
       01  STATUS-MSG            PIC X(80) VALUE "BOOKING CONFIRMED - COMPUTED BY COBOL".

       01  DISP-BASE             PIC ZZZZZZ9.99.
       01  DISP-BULK             PIC ZZZZZZ9.99.
       01  DISP-ADDONS           PIC ZZZZZZ9.99.
       01  DISP-PROMO            PIC ZZZZZZ9.99.
       01  DISP-SAVINGS          PIC ZZZZZZ9.99.
       01  DISP-TOTAL            PIC ZZZZZZ9.99.

       PROCEDURE DIVISION.
       MAIN-LOGIC.
           ACCEPT RAW-INPUT

           UNSTRING RAW-INPUT DELIMITED BY "|"
               INTO IN-SVC-CODE
                    IN-RATE-STR
                    IN-KG-STR
                    IN-DETERGENT
                    IN-RUSH
                    IN-DELIVERY
                    IN-PROMO
               WITH POINTER PTR
           END-UNSTRING

           MOVE FUNCTION UPPER-CASE(FUNCTION TRIM(IN-SVC-CODE))
               TO IN-SVC-CODE
           MOVE FUNCTION UPPER-CASE(FUNCTION TRIM(IN-DETERGENT))
               TO IN-DETERGENT
           MOVE FUNCTION UPPER-CASE(FUNCTION TRIM(IN-RUSH))
               TO IN-RUSH
           MOVE FUNCTION UPPER-CASE(FUNCTION TRIM(IN-DELIVERY))
               TO IN-DELIVERY
           MOVE FUNCTION UPPER-CASE(FUNCTION TRIM(IN-PROMO))
               TO IN-PROMO

           MOVE FUNCTION NUMVAL(IN-RATE-STR) TO SVC-RATE
           MOVE FUNCTION NUMVAL(IN-KG-STR)   TO LOAD-KG

           IF LOAD-KG <= 0 OR LOAD-KG > 100
               MOVE "98" TO STATUS-CODE
               MOVE "INVALID WEIGHT (MUST BE 1 KG TO 100 KG)" TO STATUS-MSG
               PERFORM OUTPUT-RESULT
               STOP RUN
           END-IF

           IF SVC-RATE <= 0
               MOVE "97" TO STATUS-CODE
               MOVE "INVALID LAUNDRY SERVICE SELECTED" TO STATUS-MSG
               PERFORM OUTPUT-RESULT
               STOP RUN
           END-IF

           COMPUTE BASE-CHARGE = SVC-RATE * LOAD-KG

           IF LOAD-KG >= 8
               COMPUTE BULK-DISCOUNT = BASE-CHARGE * 0.05
           ELSE
               MOVE 0 TO BULK-DISCOUNT
           END-IF

           IF IN-DETERGENT = "Y"
               MOVE 15.00 TO ADDON-DETERGENT
           END-IF

           IF IN-RUSH = "Y"
               MOVE 25.00 TO ADDON-RUSH
           END-IF

           IF IN-DELIVERY = "Y"
               MOVE 80.00 TO ADDON-DELIVERY
           END-IF

           COMPUTE ADDONS-TOTAL =
               ADDON-DETERGENT + ADDON-RUSH + ADDON-DELIVERY

           COMPUTE NET-BEFORE-PROMO =
               BASE-CHARGE - BULK-DISCOUNT + ADDONS-TOTAL

           EVALUATE IN-PROMO
               WHEN "SUKI10"
                   COMPUTE PROMO-DISCOUNT = NET-BEFORE-PROMO * 0.10
                   MOVE "SUKI10 APPLIED (10% OFF)" TO PROMO-NOTE
               WHEN "FIRST20"
                   IF NET-BEFORE-PROMO >= 100.00
                       MOVE 20.00 TO PROMO-DISCOUNT
                       MOVE "FIRST20 APPLIED (-P20.00)" TO PROMO-NOTE
                   ELSE
                       MOVE 0 TO PROMO-DISCOUNT
                       MOVE "FIRST20 NEEDS MIN P100.00" TO PROMO-NOTE
                   END-IF
               WHEN "SENIOR20"
                   COMPUTE PROMO-DISCOUNT = NET-BEFORE-PROMO * 0.20
                   MOVE "SENIOR/PWD APPLIED (20% OFF)" TO PROMO-NOTE
               WHEN "NONE"
                   MOVE 0 TO PROMO-DISCOUNT
                   MOVE "NO PROMO CODE" TO PROMO-NOTE
               WHEN ""
                   MOVE 0 TO PROMO-DISCOUNT
                   MOVE "NO PROMO CODE" TO PROMO-NOTE
               WHEN OTHER
                   MOVE 0 TO PROMO-DISCOUNT
                   MOVE "INVALID PROMO CODE" TO PROMO-NOTE
           END-EVALUATE

           IF PROMO-DISCOUNT > NET-BEFORE-PROMO
               MOVE NET-BEFORE-PROMO TO PROMO-DISCOUNT
           END-IF

           COMPUTE GRAND-TOTAL = NET-BEFORE-PROMO - PROMO-DISCOUNT
           COMPUTE TOTAL-SAVINGS = BULK-DISCOUNT + PROMO-DISCOUNT

           PERFORM OUTPUT-RESULT
           STOP RUN.

       OUTPUT-RESULT.
           MOVE BASE-CHARGE     TO DISP-BASE
           MOVE BULK-DISCOUNT   TO DISP-BULK
           MOVE ADDONS-TOTAL    TO DISP-ADDONS
           MOVE PROMO-DISCOUNT  TO DISP-PROMO
           MOVE TOTAL-SAVINGS   TO DISP-SAVINGS
           MOVE GRAND-TOTAL     TO DISP-TOTAL

           DISPLAY "STATUS|" STATUS-CODE
                   "|MSG|" FUNCTION TRIM(STATUS-MSG)
                   "|BASE|" FUNCTION TRIM(DISP-BASE)
                   "|BULK|" FUNCTION TRIM(DISP-BULK)
                   "|ADDONS|" FUNCTION TRIM(DISP-ADDONS)
                   "|PROMO|" FUNCTION TRIM(DISP-PROMO)
                   "|PNOTE|" FUNCTION TRIM(PROMO-NOTE)
                   "|SAVINGS|" FUNCTION TRIM(DISP-SAVINGS)
                   "|TOTAL|" FUNCTION TRIM(DISP-TOTAL).