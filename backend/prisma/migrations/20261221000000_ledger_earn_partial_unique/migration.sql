-- Proportional refunds post one REVERSE row per refund against the same payment,
-- so the full (cafeId, paymentId, type) unique would swallow every reversal after
-- the first (the savepoint in crm.repository hides it as a P2002 no-op).
-- Keep EARN dedup as a partial unique index instead; REFUND-level dedup stays on
-- (cafeId, refundId, type).
DROP INDEX "LoyaltyLedger_cafeId_paymentId_type_key";
CREATE UNIQUE INDEX "LoyaltyLedger_cafe_payment_earn_key"
  ON "LoyaltyLedger" ("cafeId", "paymentId")
  WHERE "type" = 'EARN';
CREATE INDEX "LoyaltyLedger_cafeId_paymentId_type_idx"
  ON "LoyaltyLedger" ("cafeId", "paymentId", "type");
