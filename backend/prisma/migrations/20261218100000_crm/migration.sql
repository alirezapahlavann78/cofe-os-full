-- Sprint 07: customers, CRM segmentation and loyalty (additive)

-- Enums
CREATE TYPE "CustomerStatus" AS ENUM ('ACTIVE', 'INACTIVE');
CREATE TYPE "LoyaltyLedgerType" AS ENUM ('EARN', 'REDEEM', 'EXPIRE', 'ADJUST', 'REVERSE');
CREATE TYPE "TierChangeReason" AS ENUM ('AUTO', 'MANUAL');
CREATE TYPE "RedemptionStatus" AS ENUM ('COMPLETED', 'CANCELLED');

-- Customers (unified identity per cafe; phone unique per cafe when present)
CREATE TABLE "Customer" (
    "id" TEXT NOT NULL,
    "cafeId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "phone" TEXT,
    "email" TEXT,
    "notes" TEXT NOT NULL DEFAULT '',
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "status" "CustomerStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Customer_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Customer_id_cafeId_key" ON "Customer"("id", "cafeId");
CREATE UNIQUE INDEX "Customer_cafeId_phone_key" ON "Customer"("cafeId", "phone");
CREATE INDEX "Customer_cafeId_status_idx" ON "Customer"("cafeId", "status");
CREATE INDEX "Customer_cafeId_createdAt_idx" ON "Customer"("cafeId", "createdAt");
ALTER TABLE "Customer" ADD CONSTRAINT "Customer_cafeId_fkey" FOREIGN KEY ("cafeId") REFERENCES "Cafe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Order attribution (set once at creation; never rewritten)
ALTER TABLE "Order" ADD COLUMN "customerId" TEXT;
CREATE INDEX "Order_cafeId_customerId_createdAt_idx" ON "Order"("cafeId", "customerId", "createdAt");
ALTER TABLE "Order" ADD CONSTRAINT "Order_customerId_cafeId_fkey" FOREIGN KEY ("customerId", "cafeId") REFERENCES "Customer"("id", "cafeId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Configurable customer segments (condition tree evaluated server-side)
CREATE TABLE "CustomerSegment" (
    "id" TEXT NOT NULL,
    "cafeId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "conditions" JSONB NOT NULL,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CustomerSegment_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "CustomerSegment_id_cafeId_key" ON "CustomerSegment"("id", "cafeId");
CREATE INDEX "CustomerSegment_cafeId_isActive_idx" ON "CustomerSegment"("cafeId", "isActive");
ALTER TABLE "CustomerSegment" ADD CONSTRAINT "CustomerSegment_cafeId_fkey" FOREIGN KEY ("cafeId") REFERENCES "Cafe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Loyalty configuration (one row per cafe)
CREATE TABLE "LoyaltySettings" (
    "id" TEXT NOT NULL,
    "cafeId" TEXT NOT NULL,
    "earnRate" DECIMAL(12,4) NOT NULL DEFAULT 0,
    "pointValue" DECIMAL(12,4) NOT NULL DEFAULT 0,
    "minPurchase" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "maxEarnPerOrder" INTEGER NOT NULL DEFAULT 0,
    "pendingDays" INTEGER NOT NULL DEFAULT 0,
    "expiryDays" INTEGER NOT NULL DEFAULT 0,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "LoyaltySettings_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "LoyaltySettings_cafeId_key" ON "LoyaltySettings"("cafeId");
ALTER TABLE "LoyaltySettings" ADD CONSTRAINT "LoyaltySettings_cafeId_fkey" FOREIGN KEY ("cafeId") REFERENCES "Cafe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Loyalty account (row locked FOR UPDATE by the service; balance never negative)
CREATE TABLE "LoyaltyAccount" (
    "id" TEXT NOT NULL,
    "cafeId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "balance" INTEGER NOT NULL DEFAULT 0,
    "earnedTotal" INTEGER NOT NULL DEFAULT 0,
    "redeemedTotal" INTEGER NOT NULL DEFAULT 0,
    "expiredTotal" INTEGER NOT NULL DEFAULT 0,
    "reversedTotal" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "LoyaltyAccount_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "LoyaltyAccount_customerId_cafeId_key" ON "LoyaltyAccount"("customerId", "cafeId");
CREATE UNIQUE INDEX "LoyaltyAccount_id_cafeId_key" ON "LoyaltyAccount"("id", "cafeId");
CREATE INDEX "LoyaltyAccount_cafeId_idx" ON "LoyaltyAccount"("cafeId");
ALTER TABLE "LoyaltyAccount" ADD CONSTRAINT "LoyaltyAccount_cafeId_fkey" FOREIGN KEY ("cafeId") REFERENCES "Cafe"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LoyaltyAccount" ADD CONSTRAINT "LoyaltyAccount_customerId_cafeId_fkey" FOREIGN KEY ("customerId", "cafeId") REFERENCES "Customer"("id", "cafeId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Rewards catalog
CREATE TABLE "Reward" (
    "id" TEXT NOT NULL,
    "cafeId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "description" TEXT NOT NULL DEFAULT '',
    "requiredPoints" INTEGER NOT NULL,
    "stock" INTEGER,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "expiresAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Reward_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Reward_requiredPoints_positive" CHECK ("requiredPoints" > 0)
);
CREATE UNIQUE INDEX "Reward_id_cafeId_key" ON "Reward"("id", "cafeId");
CREATE INDEX "Reward_cafeId_isActive_idx" ON "Reward"("cafeId", "isActive");
ALTER TABLE "Reward" ADD CONSTRAINT "Reward_cafeId_fkey" FOREIGN KEY ("cafeId") REFERENCES "Cafe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Reward redemptions (points are deducted through the ledger, never cash)
CREATE TABLE "RewardRedemption" (
    "id" TEXT NOT NULL,
    "cafeId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "rewardId" TEXT NOT NULL,
    "rewardName" TEXT NOT NULL,
    "pointsSpent" INTEGER NOT NULL,
    "status" "RedemptionStatus" NOT NULL DEFAULT 'COMPLETED',
    "cancelledAt" TIMESTAMP(3),
    "actorId" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RewardRedemption_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "RewardRedemption_pointsSpent_positive" CHECK ("pointsSpent" > 0)
);
CREATE UNIQUE INDEX "RewardRedemption_id_cafeId_key" ON "RewardRedemption"("id", "cafeId");
CREATE INDEX "RewardRedemption_cafeId_customerId_idx" ON "RewardRedemption"("cafeId", "customerId");
CREATE INDEX "RewardRedemption_cafeId_status_idx" ON "RewardRedemption"("cafeId", "status");
ALTER TABLE "RewardRedemption" ADD CONSTRAINT "RewardRedemption_cafeId_fkey" FOREIGN KEY ("cafeId") REFERENCES "Cafe"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RewardRedemption" ADD CONSTRAINT "RewardRedemption_customerId_cafeId_fkey" FOREIGN KEY ("customerId", "cafeId") REFERENCES "Customer"("id", "cafeId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "RewardRedemption" ADD CONSTRAINT "RewardRedemption_rewardId_cafeId_fkey" FOREIGN KEY ("rewardId", "cafeId") REFERENCES "Reward"("id", "cafeId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Membership tiers
CREATE TABLE "MembershipTier" (
    "id" TEXT NOT NULL,
    "cafeId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "minSpend" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "minOrders" INTEGER NOT NULL DEFAULT 0,
    "benefits" JSONB NOT NULL DEFAULT '[]',
    "validityDays" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "MembershipTier_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "MembershipTier_id_cafeId_key" ON "MembershipTier"("id", "cafeId");
CREATE INDEX "MembershipTier_cafeId_isActive_sortOrder_idx" ON "MembershipTier"("cafeId", "isActive", "sortOrder");
ALTER TABLE "MembershipTier" ADD CONSTRAINT "MembershipTier_cafeId_fkey" FOREIGN KEY ("cafeId") REFERENCES "Cafe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Tier change history (append-only)
CREATE TABLE "CustomerTierHistory" (
    "id" TEXT NOT NULL,
    "cafeId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "fromTierId" TEXT,
    "toTierId" TEXT,
    "reason" "TierChangeReason" NOT NULL,
    "validUntil" TIMESTAMP(3),
    "actorId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CustomerTierHistory_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "CustomerTierHistory_id_cafeId_key" ON "CustomerTierHistory"("id", "cafeId");
CREATE INDEX "CustomerTierHistory_cafeId_customerId_createdAt_idx" ON "CustomerTierHistory"("cafeId", "customerId", "createdAt");
ALTER TABLE "CustomerTierHistory" ADD CONSTRAINT "CustomerTierHistory_cafeId_fkey" FOREIGN KEY ("cafeId") REFERENCES "Cafe"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CustomerTierHistory" ADD CONSTRAINT "CustomerTierHistory_customerId_cafeId_fkey" FOREIGN KEY ("customerId", "cafeId") REFERENCES "Customer"("id", "cafeId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CustomerTierHistory" ADD CONSTRAINT "CustomerTierHistory_fromTierId_cafeId_fkey" FOREIGN KEY ("fromTierId", "cafeId") REFERENCES "MembershipTier"("id", "cafeId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "CustomerTierHistory" ADD CONSTRAINT "CustomerTierHistory_toTierId_cafeId_fkey" FOREIGN KEY ("toTierId", "cafeId") REFERENCES "MembershipTier"("id", "cafeId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Loyalty points ledger (append-only; one EARN per payment, one REVERSE per refund)
CREATE TABLE "LoyaltyLedger" (
    "id" TEXT NOT NULL,
    "cafeId" TEXT NOT NULL,
    "customerId" TEXT NOT NULL,
    "accountId" TEXT NOT NULL,
    "type" "LoyaltyLedgerType" NOT NULL,
    "points" INTEGER NOT NULL,
    "balanceAfter" INTEGER NOT NULL,
    "reason" TEXT NOT NULL DEFAULT '',
    "paymentId" TEXT,
    "refundId" TEXT,
    "orderId" TEXT,
    "redemptionId" TEXT,
    "sourceLedgerId" TEXT,
    "availableAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMP(3),
    "actorId" TEXT,
    "requestId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "LoyaltyLedger_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "LoyaltyLedger_id_cafeId_key" ON "LoyaltyLedger"("id", "cafeId");
CREATE UNIQUE INDEX "LoyaltyLedger_cafeId_paymentId_type_key" ON "LoyaltyLedger"("cafeId", "paymentId", "type");
CREATE UNIQUE INDEX "LoyaltyLedger_cafeId_refundId_type_key" ON "LoyaltyLedger"("cafeId", "refundId", "type");
CREATE INDEX "LoyaltyLedger_cafeId_customerId_createdAt_idx" ON "LoyaltyLedger"("cafeId", "customerId", "createdAt");
CREATE INDEX "LoyaltyLedger_cafeId_accountId_idx" ON "LoyaltyLedger"("cafeId", "accountId");
CREATE INDEX "LoyaltyLedger_cafeId_expiresAt_idx" ON "LoyaltyLedger"("cafeId", "expiresAt");
ALTER TABLE "LoyaltyLedger" ADD CONSTRAINT "LoyaltyLedger_cafeId_fkey" FOREIGN KEY ("cafeId") REFERENCES "Cafe"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "LoyaltyLedger" ADD CONSTRAINT "LoyaltyLedger_accountId_cafeId_fkey" FOREIGN KEY ("accountId", "cafeId") REFERENCES "LoyaltyAccount"("id", "cafeId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LoyaltyLedger" ADD CONSTRAINT "LoyaltyLedger_paymentId_cafeId_fkey" FOREIGN KEY ("paymentId", "cafeId") REFERENCES "Payment"("id", "cafeId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LoyaltyLedger" ADD CONSTRAINT "LoyaltyLedger_refundId_cafeId_fkey" FOREIGN KEY ("refundId", "cafeId") REFERENCES "Refund"("id", "cafeId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LoyaltyLedger" ADD CONSTRAINT "LoyaltyLedger_orderId_cafeId_fkey" FOREIGN KEY ("orderId", "cafeId") REFERENCES "Order"("id", "cafeId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LoyaltyLedger" ADD CONSTRAINT "LoyaltyLedger_redemptionId_cafeId_fkey" FOREIGN KEY ("redemptionId", "cafeId") REFERENCES "RewardRedemption"("id", "cafeId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "LoyaltyLedger" ADD CONSTRAINT "LoyaltyLedger_sourceLedgerId_cafeId_fkey" FOREIGN KEY ("sourceLedgerId", "cafeId") REFERENCES "LoyaltyLedger"("id", "cafeId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Idempotency ledger for CRM writes
CREATE TABLE "CrmOperation" (
    "id" TEXT NOT NULL,
    "cafeId" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "operation" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "resultId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CrmOperation_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "CrmOperation_cafeId_requestId_key" ON "CrmOperation"("cafeId", "requestId");
CREATE INDEX "CrmOperation_cafeId_createdAt_idx" ON "CrmOperation"("cafeId", "createdAt");
ALTER TABLE "CrmOperation" ADD CONSTRAINT "CrmOperation_cafeId_fkey" FOREIGN KEY ("cafeId") REFERENCES "Cafe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Append-only enforcement for CRM/loyalty history.
CREATE OR REPLACE FUNCTION crm_immutable() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'immutable crm history'; END $$;
CREATE TRIGGER "LoyaltyLedger_immutable" BEFORE UPDATE OR DELETE ON "LoyaltyLedger" FOR EACH ROW EXECUTE FUNCTION crm_immutable();
CREATE TRIGGER "CustomerTierHistory_immutable" BEFORE UPDATE OR DELETE ON "CustomerTierHistory" FOR EACH ROW EXECUTE FUNCTION crm_immutable();

-- Points balances can never go negative at the database level either.
CREATE OR REPLACE FUNCTION loyalty_no_negative() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF NEW."balance" < 0 THEN RAISE EXCEPTION 'negative loyalty balance'; END IF; RETURN NEW; END $$;
CREATE TRIGGER "LoyaltyAccount_no_negative" BEFORE UPDATE ON "LoyaltyAccount" FOR EACH ROW EXECUTE FUNCTION loyalty_no_negative();
