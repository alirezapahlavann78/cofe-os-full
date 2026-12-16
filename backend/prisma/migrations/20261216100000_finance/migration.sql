-- Sprint 06: finance, cash register and payments (additive)

-- Extend existing payment methods (legacy values preserved).
ALTER TYPE "PaymentMethod" ADD VALUE IF NOT EXISTS 'CARD';
ALTER TYPE "PaymentMethod" ADD VALUE IF NOT EXISTS 'BANK_TRANSFER';

-- Enums
CREATE TYPE "PaymentStatus" AS ENUM ('PENDING', 'COMPLETED', 'FAILED', 'CANCELLED', 'PARTIALLY_REFUNDED', 'REFUNDED');
CREATE TYPE "OrderPaymentStatus" AS ENUM ('UNPAID', 'PARTIALLY_PAID', 'PAID', 'PARTIALLY_REFUNDED', 'REFUNDED');
CREATE TYPE "RegisterSessionStatus" AS ENUM ('OPEN', 'CLOSED');
CREATE TYPE "CashDirection" AS ENUM ('INFLOW', 'OUTFLOW');
CREATE TYPE "CashKind" AS ENUM ('PAYMENT', 'EXPENSE', 'REFUND', 'MANUAL_IN', 'MANUAL_OUT', 'ADJUSTMENT');
CREATE TYPE "ExpenseStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');
CREATE TYPE "RefundStatus" AS ENUM ('PENDING', 'COMPLETED', 'REJECTED');
CREATE TYPE "ReconciliationStatus" AS ENUM ('BALANCED', 'DISCREPANCY', 'RESOLVED');

-- Order payment state (operational status stays independent).
ALTER TABLE "Order" ADD COLUMN "paymentStatus" "OrderPaymentStatus" NOT NULL DEFAULT 'UNPAID';
ALTER TABLE "Order" ADD COLUMN "paidAmount" DECIMAL(12,2) NOT NULL DEFAULT 0;
ALTER TABLE "Order" ADD COLUMN "refundedAmount" DECIMAL(12,2) NOT NULL DEFAULT 0;
ALTER TABLE "Order" ADD CONSTRAINT "Order_id_cafeId_key" UNIQUE ("id", "cafeId");

-- Cash registers and sessions
CREATE TABLE "CashRegister" (
    "id" TEXT NOT NULL,
    "cafeId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "code" TEXT NOT NULL DEFAULT '',
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "CashRegister_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "CashRegister_id_cafeId_key" ON "CashRegister"("id", "cafeId");
CREATE UNIQUE INDEX "CashRegister_cafeId_branchId_name_key" ON "CashRegister"("cafeId", "branchId", "name");
CREATE INDEX "CashRegister_cafeId_branchId_isActive_idx" ON "CashRegister"("cafeId", "branchId", "isActive");
ALTER TABLE "CashRegister" ADD CONSTRAINT "CashRegister_cafeId_fkey" FOREIGN KEY ("cafeId") REFERENCES "Cafe"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CashRegister" ADD CONSTRAINT "CashRegister_branchId_cafeId_fkey" FOREIGN KEY ("branchId", "cafeId") REFERENCES "Branch"("id", "cafeId") ON DELETE RESTRICT ON UPDATE CASCADE;

CREATE TABLE "RegisterSession" (
    "id" TEXT NOT NULL,
    "cafeId" TEXT NOT NULL,
    "registerId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "openedBy" TEXT NOT NULL,
    "openedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "openingBalance" DECIMAL(12,2) NOT NULL,
    "status" "RegisterSessionStatus" NOT NULL DEFAULT 'OPEN',
    "closedBy" TEXT,
    "closedAt" TIMESTAMP(3),
    "expectedClosing" DECIMAL(12,2),
    "countedClosing" DECIMAL(12,2),
    "discrepancy" DECIMAL(12,2),
    "closeNote" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "RegisterSession_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "RegisterSession_id_cafeId_key" ON "RegisterSession"("id", "cafeId");
CREATE INDEX "RegisterSession_cafeId_branchId_status_idx" ON "RegisterSession"("cafeId", "branchId", "status");
CREATE INDEX "RegisterSession_cafeId_registerId_status_idx" ON "RegisterSession"("cafeId", "registerId", "status");
-- One active session per register at a time.
CREATE UNIQUE INDEX "RegisterSession_open_per_register" ON "RegisterSession"("registerId") WHERE "status" = 'OPEN';
ALTER TABLE "RegisterSession" ADD CONSTRAINT "RegisterSession_cafeId_fkey" FOREIGN KEY ("cafeId") REFERENCES "Cafe"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "RegisterSession" ADD CONSTRAINT "RegisterSession_registerId_cafeId_fkey" FOREIGN KEY ("registerId", "cafeId") REFERENCES "CashRegister"("id", "cafeId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "RegisterSession" ADD CONSTRAINT "RegisterSession_branchId_cafeId_fkey" FOREIGN KEY ("branchId", "cafeId") REFERENCES "Branch"("id", "cafeId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Payments
CREATE TABLE "Payment" (
    "id" TEXT NOT NULL,
    "cafeId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "sessionId" TEXT,
    "cashierId" TEXT NOT NULL,
    "method" "PaymentMethod" NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "currency" TEXT NOT NULL,
    "status" "PaymentStatus" NOT NULL DEFAULT 'COMPLETED',
    "reference" TEXT NOT NULL DEFAULT '',
    "note" TEXT NOT NULL DEFAULT '',
    "requestId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completedAt" TIMESTAMP(3),
    CONSTRAINT "Payment_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Payment_amount_positive" CHECK ("amount" > 0)
);
CREATE UNIQUE INDEX "Payment_id_cafeId_key" ON "Payment"("id", "cafeId");
CREATE INDEX "Payment_cafeId_createdAt_idx" ON "Payment"("cafeId", "createdAt");
CREATE INDEX "Payment_cafeId_orderId_idx" ON "Payment"("cafeId", "orderId");
CREATE INDEX "Payment_cafeId_branchId_createdAt_idx" ON "Payment"("cafeId", "branchId", "createdAt");
CREATE INDEX "Payment_cafeId_status_idx" ON "Payment"("cafeId", "status");
CREATE INDEX "Payment_cafeId_method_createdAt_idx" ON "Payment"("cafeId", "method", "createdAt");
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_cafeId_fkey" FOREIGN KEY ("cafeId") REFERENCES "Cafe"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_orderId_cafeId_fkey" FOREIGN KEY ("orderId", "cafeId") REFERENCES "Order"("id", "cafeId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_branchId_cafeId_fkey" FOREIGN KEY ("branchId", "cafeId") REFERENCES "Branch"("id", "cafeId") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Payment" ADD CONSTRAINT "Payment_sessionId_cafeId_fkey" FOREIGN KEY ("sessionId", "cafeId") REFERENCES "RegisterSession"("id", "cafeId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Refunds (compensating records; payments are never deleted)
CREATE TABLE "Refund" (
    "id" TEXT NOT NULL,
    "cafeId" TEXT NOT NULL,
    "paymentId" TEXT NOT NULL,
    "orderId" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "currency" TEXT NOT NULL,
    "method" "PaymentMethod" NOT NULL,
    "reason" TEXT NOT NULL,
    "reference" TEXT NOT NULL DEFAULT '',
    "status" "RefundStatus" NOT NULL DEFAULT 'PENDING',
    "sessionId" TEXT,
    "createdBy" TEXT NOT NULL,
    "approvedBy" TEXT,
    "approvedAt" TIMESTAMP(3),
    "rejectReason" TEXT NOT NULL DEFAULT '',
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "Refund_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Refund_amount_positive" CHECK ("amount" > 0)
);
CREATE UNIQUE INDEX "Refund_id_cafeId_key" ON "Refund"("id", "cafeId");
CREATE INDEX "Refund_cafeId_createdAt_idx" ON "Refund"("cafeId", "createdAt");
CREATE INDEX "Refund_cafeId_orderId_idx" ON "Refund"("cafeId", "orderId");
CREATE INDEX "Refund_cafeId_status_idx" ON "Refund"("cafeId", "status");
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_cafeId_fkey" FOREIGN KEY ("cafeId") REFERENCES "Cafe"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Refund" ADD CONSTRAINT "Refund_paymentId_cafeId_fkey" FOREIGN KEY ("paymentId", "cafeId") REFERENCES "Payment"("id", "cafeId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Cash transactions (append-only history)
CREATE TABLE "CashTransaction" (
    "id" TEXT NOT NULL,
    "cafeId" TEXT NOT NULL,
    "sessionId" TEXT NOT NULL,
    "registerId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "direction" "CashDirection" NOT NULL,
    "kind" "CashKind" NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "paymentId" TEXT,
    "expenseId" TEXT,
    "refundId" TEXT,
    "note" TEXT NOT NULL DEFAULT '',
    "createdBy" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "CashTransaction_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "CashTransaction_amount_positive" CHECK ("amount" > 0)
);
CREATE INDEX "CashTransaction_cafeId_branchId_createdAt_idx" ON "CashTransaction"("cafeId", "branchId", "createdAt");
CREATE INDEX "CashTransaction_cafeId_sessionId_idx" ON "CashTransaction"("cafeId", "sessionId");
CREATE INDEX "CashTransaction_cafeId_kind_createdAt_idx" ON "CashTransaction"("cafeId", "kind", "createdAt");
ALTER TABLE "CashTransaction" ADD CONSTRAINT "CashTransaction_cafeId_fkey" FOREIGN KEY ("cafeId") REFERENCES "Cafe"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "CashTransaction" ADD CONSTRAINT "CashTransaction_sessionId_cafeId_fkey" FOREIGN KEY ("sessionId", "cafeId") REFERENCES "RegisterSession"("id", "cafeId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Expenses
CREATE TABLE "Expense" (
    "id" TEXT NOT NULL,
    "cafeId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "sessionId" TEXT,
    "category" TEXT NOT NULL,
    "amount" DECIMAL(12,2) NOT NULL,
    "currency" TEXT NOT NULL,
    "expenseDate" TIMESTAMP(3) NOT NULL,
    "description" TEXT NOT NULL,
    "notes" TEXT NOT NULL DEFAULT '',
    "receiptUrl" TEXT NOT NULL DEFAULT '',
    "method" "PaymentMethod" NOT NULL,
    "status" "ExpenseStatus" NOT NULL DEFAULT 'PENDING',
    "createdBy" TEXT NOT NULL,
    "approvedBy" TEXT,
    "approvedAt" TIMESTAMP(3),
    "rejectReason" TEXT NOT NULL DEFAULT '',
    "archivedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "Expense_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "Expense_amount_positive" CHECK ("amount" > 0)
);
CREATE UNIQUE INDEX "Expense_id_cafeId_key" ON "Expense"("id", "cafeId");
CREATE INDEX "Expense_cafeId_branchId_expenseDate_idx" ON "Expense"("cafeId", "branchId", "expenseDate");
CREATE INDEX "Expense_cafeId_status_idx" ON "Expense"("cafeId", "status");
CREATE INDEX "Expense_cafeId_category_idx" ON "Expense"("cafeId", "category");
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_cafeId_fkey" FOREIGN KEY ("cafeId") REFERENCES "Cafe"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Expense" ADD CONSTRAINT "Expense_branchId_cafeId_fkey" FOREIGN KEY ("branchId", "cafeId") REFERENCES "Branch"("id", "cafeId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Reconciliation snapshots (append-only)
CREATE TABLE "Reconciliation" (
    "id" TEXT NOT NULL,
    "cafeId" TEXT NOT NULL,
    "branchId" TEXT NOT NULL,
    "date" TIMESTAMP(3) NOT NULL,
    "currency" TEXT NOT NULL,
    "paymentsByMethod" JSONB NOT NULL,
    "paymentsTotal" DECIMAL(12,2) NOT NULL,
    "refundsTotal" DECIMAL(12,2) NOT NULL,
    "expensesTotal" DECIMAL(12,2) NOT NULL,
    "outstandingTotal" DECIMAL(12,2) NOT NULL,
    "expectedCash" DECIMAL(12,2) NOT NULL,
    "recordedCash" DECIMAL(12,2) NOT NULL,
    "discrepancy" DECIMAL(12,2) NOT NULL,
    "status" "ReconciliationStatus" NOT NULL DEFAULT 'BALANCED',
    "note" TEXT NOT NULL DEFAULT '',
    "snapshot" JSONB NOT NULL,
    "computedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "createdBy" TEXT NOT NULL,
    "resolvedBy" TEXT,
    "resolvedAt" TIMESTAMP(3),
    CONSTRAINT "Reconciliation_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "Reconciliation_id_cafeId_key" ON "Reconciliation"("id", "cafeId");
CREATE INDEX "Reconciliation_cafeId_branchId_date_idx" ON "Reconciliation"("cafeId", "branchId", "date");
ALTER TABLE "Reconciliation" ADD CONSTRAINT "Reconciliation_cafeId_fkey" FOREIGN KEY ("cafeId") REFERENCES "Cafe"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "Reconciliation" ADD CONSTRAINT "Reconciliation_branchId_cafeId_fkey" FOREIGN KEY ("branchId", "cafeId") REFERENCES "Branch"("id", "cafeId") ON DELETE RESTRICT ON UPDATE CASCADE;

-- Per-cafe finance settings (configurable expense categories)
CREATE TABLE "FinanceSettings" (
    "cafeId" TEXT NOT NULL,
    "expenseCategories" JSONB NOT NULL DEFAULT '[]',
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "FinanceSettings_pkey" PRIMARY KEY ("cafeId")
);
ALTER TABLE "FinanceSettings" ADD CONSTRAINT "FinanceSettings_cafeId_fkey" FOREIGN KEY ("cafeId") REFERENCES "Cafe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Idempotency ledger for finance writes
CREATE TABLE "FinanceOperation" (
    "id" TEXT NOT NULL,
    "cafeId" TEXT NOT NULL,
    "requestId" TEXT NOT NULL,
    "operation" TEXT NOT NULL,
    "requestHash" TEXT NOT NULL,
    "resultId" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "FinanceOperation_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "FinanceOperation_cafeId_requestId_key" ON "FinanceOperation"("cafeId", "requestId");
CREATE INDEX "FinanceOperation_cafeId_createdAt_idx" ON "FinanceOperation"("cafeId", "createdAt");
ALTER TABLE "FinanceOperation" ADD CONSTRAINT "FinanceOperation_cafeId_fkey" FOREIGN KEY ("cafeId") REFERENCES "Cafe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Audit history (append-only)
CREATE TABLE "AuditLog" (
    "id" TEXT NOT NULL,
    "cafeId" TEXT NOT NULL,
    "branchId" TEXT,
    "actorId" TEXT NOT NULL,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "before" JSONB,
    "after" JSONB,
    "requestId" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "AuditLog_cafeId_createdAt_idx" ON "AuditLog"("cafeId", "createdAt");
CREATE INDEX "AuditLog_cafeId_entityType_entityId_idx" ON "AuditLog"("cafeId", "entityType", "entityId");
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_cafeId_fkey" FOREIGN KEY ("cafeId") REFERENCES "Cafe"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Append-only enforcement for financial history.
CREATE OR REPLACE FUNCTION finance_immutable() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'immutable finance history'; END $$;
CREATE TRIGGER "CashTransaction_immutable" BEFORE UPDATE OR DELETE ON "CashTransaction" FOR EACH ROW EXECUTE FUNCTION finance_immutable();
CREATE TRIGGER "AuditLog_immutable" BEFORE UPDATE OR DELETE ON "AuditLog" FOR EACH ROW EXECUTE FUNCTION finance_immutable();
-- Reconciliation snapshots are immutable except for a pure status transition to RESOLVED
-- (resolution metadata only; every evaluated figure stays byte-identical).
CREATE OR REPLACE FUNCTION reconciliation_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'immutable finance history'; END IF;
  IF OLD."status" = 'RESOLVED' THEN RAISE EXCEPTION 'immutable finance history'; END IF;
  IF NEW."status" = 'RESOLVED'
     AND NEW."id" = OLD."id" AND NEW."cafeId" = OLD."cafeId" AND NEW."branchId" = OLD."branchId"
     AND NEW."date" = OLD."date" AND NEW."currency" = OLD."currency"
     AND NEW."paymentsByMethod" = OLD."paymentsByMethod" AND NEW."paymentsTotal" = OLD."paymentsTotal"
     AND NEW."refundsTotal" = OLD."refundsTotal" AND NEW."expensesTotal" = OLD."expensesTotal"
     AND NEW."outstandingTotal" = OLD."outstandingTotal" AND NEW."expectedCash" = OLD."expectedCash"
     AND NEW."recordedCash" = OLD."recordedCash" AND NEW."discrepancy" = OLD."discrepancy"
     AND NEW."note" = OLD."note" AND NEW."snapshot" = OLD."snapshot"
     AND NEW."computedAt" = OLD."computedAt" AND NEW."createdBy" = OLD."createdBy" THEN
    RETURN NEW;
  END IF;
  RAISE EXCEPTION 'immutable finance history';
END $$;
CREATE TRIGGER "Reconciliation_guard" BEFORE UPDATE OR DELETE ON "Reconciliation" FOR EACH ROW EXECUTE FUNCTION reconciliation_guard();

-- Money fields on payments and refunds never change; status transitions only.
CREATE OR REPLACE FUNCTION payment_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'immutable finance history'; END IF;
  IF NEW."amount" <> OLD."amount" OR NEW."method" <> OLD."method" OR NEW."orderId" <> OLD."orderId"
     OR NEW."cafeId" <> OLD."cafeId" OR NEW."branchId" <> OLD."branchId" OR NEW."currency" <> OLD."currency"
     OR NEW."createdAt" <> OLD."createdAt" OR NEW."cashierId" <> OLD."cashierId" THEN
    RAISE EXCEPTION 'immutable finance history';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "Payment_guard" BEFORE UPDATE OR DELETE ON "Payment" FOR EACH ROW EXECUTE FUNCTION payment_guard();

CREATE OR REPLACE FUNCTION refund_guard() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'immutable finance history'; END IF;
  IF NEW."amount" <> OLD."amount" OR NEW."paymentId" <> OLD."paymentId" OR NEW."orderId" <> OLD."orderId"
     OR NEW."cafeId" <> OLD."cafeId" OR NEW."currency" <> OLD."currency" OR NEW."method" <> OLD."method"
     OR NEW."reason" <> OLD."reason" OR NEW."createdAt" <> OLD."createdAt" OR NEW."createdBy" <> OLD."createdBy" THEN
    RAISE EXCEPTION 'immutable finance history';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER "Refund_guard" BEFORE UPDATE OR DELETE ON "Refund" FOR EACH ROW EXECUTE FUNCTION refund_guard();

-- A closed register session is never altered; corrections are new adjustment transactions.
CREATE OR REPLACE FUNCTION register_session_closed() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN IF OLD.status = 'CLOSED' THEN RAISE EXCEPTION 'closed register session'; END IF; RETURN NEW; END $$;
CREATE TRIGGER "RegisterSession_closed_guard" BEFORE UPDATE ON "RegisterSession" FOR EACH ROW EXECUTE FUNCTION register_session_closed();
