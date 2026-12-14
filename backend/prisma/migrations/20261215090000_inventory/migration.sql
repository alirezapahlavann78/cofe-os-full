BEGIN;
CREATE TYPE "InventoryUnit" AS ENUM ('G','KG','ML','L','PIECE','PACKAGE','BOTTLE','BAG');
CREATE TYPE "MovementType" AS ENUM ('OPENING_BALANCE','PURCHASE_RECEIVED','SALE_CONSUMPTION','MANUAL_INCREASE','MANUAL_DECREASE','WASTE','TRANSFER_OUT','TRANSFER_IN','STOCK_COUNT_ADJUSTMENT','REVERSAL');
CREATE TYPE "WasteReason" AS ENUM ('EXPIRED','SPOILED','PREPARATION_ERROR','DAMAGED','SPILLAGE','QUALITY_REJECTION','OTHER');
CREATE TYPE "PurchaseOrderStatus" AS ENUM ('DRAFT','SUBMITTED','APPROVED','ORDERED','PARTIALLY_RECEIVED','RECEIVED','CANCELLED');
CREATE TYPE "TransferStatus" AS ENUM ('PENDING','APPROVED','IN_TRANSIT','PARTIALLY_RECEIVED','RECEIVED','CLOSED','REJECTED','CANCELLED');
CREATE TYPE "NegativeStockPolicy" AS ENUM ('BLOCK','ALLOW','MANAGER_OVERRIDE');
CREATE TYPE "AlertType" AS ENUM ('LOW_STOCK','OUT_OF_STOCK','EXPIRING_SOON','EXPIRED','PO_PENDING','TRANSFER_PENDING','DISCREPANCY');
CREATE TYPE "AlertSeverity" AS ENUM ('INFO','WARNING','CRITICAL');

ALTER TABLE "CafeMembership" ADD UNIQUE(id,"cafeId");
ALTER TABLE "Variant" ADD UNIQUE(id,"cafeId");
ALTER TABLE "OrderItem" ADD "variantId" TEXT;
ALTER TABLE "Order" ADD "branchId" TEXT;

CREATE TABLE "Branch" (
 id TEXT PRIMARY KEY, "cafeId" TEXT NOT NULL REFERENCES "Cafe" ON DELETE CASCADE ON UPDATE CASCADE,
 name TEXT NOT NULL, code TEXT NOT NULL, address TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '',
 "contactName" TEXT NOT NULL DEFAULT '', "openingHours" TEXT NOT NULL DEFAULT '', currency TEXT NOT NULL DEFAULT 'IRT',
 "isActive" BOOLEAN NOT NULL DEFAULT true, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMP(3) NOT NULL, UNIQUE(id,"cafeId"), UNIQUE("cafeId",code), UNIQUE("cafeId",name)
);
CREATE INDEX "Branch_cafeId_isActive_idx" ON "Branch"("cafeId","isActive");
ALTER TABLE "Order" ADD FOREIGN KEY ("branchId","cafeId") REFERENCES "Branch"(id,"cafeId") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE TABLE "BranchAccess" (
 id TEXT PRIMARY KEY, "cafeId" TEXT NOT NULL, "membershipId" TEXT NOT NULL, "branchId" TEXT NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY ("membershipId","cafeId") REFERENCES "CafeMembership"(id,"cafeId") ON DELETE CASCADE ON UPDATE CASCADE,
 FOREIGN KEY ("branchId","cafeId") REFERENCES "Branch"(id,"cafeId") ON DELETE CASCADE ON UPDATE CASCADE,
 UNIQUE("membershipId","branchId")
);
CREATE INDEX "BranchAccess_cafeId_branchId_idx" ON "BranchAccess"("cafeId","branchId");

CREATE TABLE "IngredientCategory" (
 id TEXT PRIMARY KEY, "cafeId" TEXT NOT NULL REFERENCES "Cafe" ON DELETE CASCADE ON UPDATE CASCADE,
 name TEXT NOT NULL, english TEXT NOT NULL DEFAULT '', description TEXT NOT NULL DEFAULT '',
 "isActive" BOOLEAN NOT NULL DEFAULT true, archived BOOLEAN NOT NULL DEFAULT false, "sortOrder" INTEGER NOT NULL DEFAULT 0,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 UNIQUE(id,"cafeId"), UNIQUE("cafeId",name)
);
CREATE INDEX "IngredientCategory_cafeId_archived_sortOrder_idx" ON "IngredientCategory"("cafeId",archived,"sortOrder");
CREATE TABLE "Supplier" (
 id TEXT PRIMARY KEY, "cafeId" TEXT NOT NULL REFERENCES "Cafe" ON DELETE CASCADE ON UPDATE CASCADE,
 name TEXT NOT NULL, code TEXT NOT NULL, "contactName" TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '',
 email TEXT NOT NULL DEFAULT '', address TEXT NOT NULL DEFAULT '', notes TEXT NOT NULL DEFAULT '',
 "isActive" BOOLEAN NOT NULL DEFAULT true, "archivedAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMP(3) NOT NULL, UNIQUE(id,"cafeId"), UNIQUE("cafeId",code), UNIQUE("cafeId",name)
);
CREATE INDEX "Supplier_cafeId_archivedAt_idx" ON "Supplier"("cafeId","archivedAt");
CREATE TABLE "Ingredient" (
 id TEXT PRIMARY KEY, "cafeId" TEXT NOT NULL REFERENCES "Cafe" ON DELETE CASCADE ON UPDATE CASCADE,
 "categoryId" TEXT NOT NULL, name TEXT NOT NULL, english TEXT NOT NULL DEFAULT '', code TEXT NOT NULL,
 description TEXT NOT NULL DEFAULT '', "baseUnit" "InventoryUnit" NOT NULL, "imageUrl" TEXT NOT NULL DEFAULT '',
 "isActive" BOOLEAN NOT NULL DEFAULT true, "archivedAt" TIMESTAMP(3), "minStock" DECIMAL(18,4) NOT NULL DEFAULT 0,
 "preferredStock" DECIMAL(18,4) NOT NULL DEFAULT 0, "defaultSupplierId" TEXT, notes TEXT NOT NULL DEFAULT '',
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 UNIQUE(id,"cafeId"), UNIQUE("cafeId",code),
 FOREIGN KEY ("categoryId","cafeId") REFERENCES "IngredientCategory"(id,"cafeId") ON DELETE RESTRICT ON UPDATE CASCADE,
 FOREIGN KEY ("defaultSupplierId","cafeId") REFERENCES "Supplier"(id,"cafeId") ON DELETE RESTRICT ON UPDATE CASCADE,
 CHECK ("minStock">=0 AND "preferredStock">=0)
);
CREATE INDEX "Ingredient_cafeId_categoryId_archivedAt_idx" ON "Ingredient"("cafeId","categoryId","archivedAt");
CREATE INDEX "Ingredient_cafeId_name_idx" ON "Ingredient"("cafeId",name);
CREATE TABLE "SupplierIngredient" (
 "cafeId" TEXT NOT NULL REFERENCES "Cafe" ON DELETE CASCADE ON UPDATE CASCADE, "supplierId" TEXT NOT NULL,
 "ingredientId" TEXT NOT NULL, "supplierSku" TEXT NOT NULL DEFAULT '', "lastCost" DECIMAL(14,4),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY("supplierId","ingredientId"),
 FOREIGN KEY ("supplierId","cafeId") REFERENCES "Supplier"(id,"cafeId") ON DELETE CASCADE ON UPDATE CASCADE,
 FOREIGN KEY ("ingredientId","cafeId") REFERENCES "Ingredient"(id,"cafeId") ON DELETE CASCADE ON UPDATE CASCADE
);
CREATE INDEX "SupplierIngredient_cafeId_ingredientId_idx" ON "SupplierIngredient"("cafeId","ingredientId");

CREATE TABLE "StockBalance" (
 id TEXT PRIMARY KEY, "cafeId" TEXT NOT NULL REFERENCES "Cafe" ON DELETE CASCADE ON UPDATE CASCADE,
 "branchId" TEXT NOT NULL, "ingredientId" TEXT NOT NULL, quantity DECIMAL(18,4) NOT NULL DEFAULT 0,
 "inTransit" DECIMAL(18,4) NOT NULL DEFAULT 0, "avgCost" DECIMAL(14,4) NOT NULL DEFAULT 0, "lastMovementAt" TIMESTAMP(3),
 "updatedAt" TIMESTAMP(3) NOT NULL, UNIQUE("cafeId","branchId","ingredientId"),
 FOREIGN KEY ("branchId","cafeId") REFERENCES "Branch"(id,"cafeId") ON DELETE RESTRICT ON UPDATE CASCADE,
 FOREIGN KEY ("ingredientId","cafeId") REFERENCES "Ingredient"(id,"cafeId") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "StockBalance_cafeId_ingredientId_idx" ON "StockBalance"("cafeId","ingredientId");
CREATE TABLE "StockMovement" (
 id TEXT PRIMARY KEY, "cafeId" TEXT NOT NULL REFERENCES "Cafe" ON DELETE CASCADE ON UPDATE CASCADE,
 "branchId" TEXT NOT NULL, "ingredientId" TEXT NOT NULL, type "MovementType" NOT NULL,
 quantity DECIMAL(18,4) NOT NULL, "balanceAfter" DECIMAL(18,4) NOT NULL, "unitCost" DECIMAL(14,4),
 "totalCost" DECIMAL(18,4), "referenceType" TEXT, "referenceId" TEXT, "reversalOfId" TEXT UNIQUE,
 "idempotencyKey" TEXT, "userId" TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE("cafeId","idempotencyKey"),
 FOREIGN KEY ("branchId","cafeId") REFERENCES "Branch"(id,"cafeId") ON DELETE RESTRICT ON UPDATE CASCADE,
 FOREIGN KEY ("ingredientId","cafeId") REFERENCES "Ingredient"(id,"cafeId") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "StockMovement_cafeId_branchId_createdAt_idx" ON "StockMovement"("cafeId","branchId","createdAt");
CREATE INDEX "StockMovement_cafeId_ingredientId_createdAt_idx" ON "StockMovement"("cafeId","ingredientId","createdAt");
CREATE INDEX "StockMovement_cafeId_type_createdAt_idx" ON "StockMovement"("cafeId",type,"createdAt");
CREATE INDEX "StockMovement_referenceType_referenceId_idx" ON "StockMovement"("referenceType","referenceId");
CREATE TABLE "StockBatch" (
 id TEXT PRIMARY KEY, "cafeId" TEXT NOT NULL REFERENCES "Cafe" ON DELETE CASCADE ON UPDATE CASCADE,
 "branchId" TEXT NOT NULL, "ingredientId" TEXT NOT NULL, "supplierId" TEXT, "purchaseOrderId" TEXT,
 code TEXT NOT NULL, "receivedQuantity" DECIMAL(18,4) NOT NULL, "remainingQuantity" DECIMAL(18,4) NOT NULL,
 "unitCost" DECIMAL(14,4) NOT NULL, "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "expiresAt" TIMESTAMP(3), note TEXT NOT NULL DEFAULT '', "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE(id,"cafeId"), UNIQUE("cafeId",code),
 FOREIGN KEY ("branchId","cafeId") REFERENCES "Branch"(id,"cafeId") ON DELETE RESTRICT ON UPDATE CASCADE,
 FOREIGN KEY ("ingredientId","cafeId") REFERENCES "Ingredient"(id,"cafeId") ON DELETE RESTRICT ON UPDATE CASCADE,
 FOREIGN KEY ("supplierId","cafeId") REFERENCES "Supplier"(id,"cafeId") ON DELETE RESTRICT ON UPDATE CASCADE,
 CHECK ("receivedQuantity">0 AND "remainingQuantity">=0 AND "remainingQuantity"<="receivedQuantity" AND "unitCost">=0)
);
CREATE INDEX "StockBatch_cafeId_branchId_ingredientId_expiresAt_idx" ON "StockBatch"("cafeId","branchId","ingredientId","expiresAt");
CREATE INDEX "StockBatch_cafeId_expiresAt_idx" ON "StockBatch"("cafeId","expiresAt");

CREATE TABLE "Recipe" (
 id TEXT PRIMARY KEY, "cafeId" TEXT NOT NULL REFERENCES "Cafe" ON DELETE CASCADE ON UPDATE CASCADE,
 "productId" TEXT NOT NULL, "variantId" TEXT, "variantKey" TEXT NOT NULL DEFAULT '', version INTEGER NOT NULL,
 active BOOLEAN NOT NULL DEFAULT true, notes TEXT NOT NULL DEFAULT '', "createdBy" TEXT NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(id,"cafeId"),
 UNIQUE("cafeId","productId","variantKey",version),
 FOREIGN KEY ("productId","cafeId") REFERENCES "Product"(id,"cafeId") ON DELETE RESTRICT ON UPDATE CASCADE,
 FOREIGN KEY ("variantId","cafeId") REFERENCES "Variant"(id,"cafeId") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "Recipe_cafeId_productId_active_idx" ON "Recipe"("cafeId","productId",active);
CREATE TABLE "RecipeLine" (
 id TEXT PRIMARY KEY, "cafeId" TEXT NOT NULL REFERENCES "Cafe" ON DELETE CASCADE ON UPDATE CASCADE,
 "recipeId" TEXT NOT NULL, "ingredientId" TEXT NOT NULL, quantity DECIMAL(18,4) NOT NULL,
 "enteredQuantity" DECIMAL(18,4) NOT NULL, "enteredUnit" "InventoryUnit" NOT NULL, "unitCost" DECIMAL(14,4) NOT NULL DEFAULT 0,
 UNIQUE("recipeId","ingredientId"),
 FOREIGN KEY ("recipeId","cafeId") REFERENCES "Recipe"(id,"cafeId") ON DELETE RESTRICT ON UPDATE CASCADE,
 FOREIGN KEY ("ingredientId","cafeId") REFERENCES "Ingredient"(id,"cafeId") ON DELETE RESTRICT ON UPDATE CASCADE,
 CHECK (quantity>=0 AND "enteredQuantity">0)
);
CREATE INDEX "RecipeLine_cafeId_ingredientId_idx" ON "RecipeLine"("cafeId","ingredientId");

CREATE TABLE "OrderConsumption" (
 id TEXT PRIMARY KEY, "cafeId" TEXT NOT NULL REFERENCES "Cafe" ON DELETE CASCADE ON UPDATE CASCADE,
 "orderId" TEXT NOT NULL, "orderItemId" TEXT NOT NULL UNIQUE, "productId" TEXT NOT NULL,
 "productNameSnapshot" TEXT NOT NULL, "recipeId" TEXT, "recipeVersion" INTEGER, "branchId" TEXT NOT NULL,
 warning TEXT, "consumedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE(id,"cafeId"), UNIQUE("orderId","orderItemId"),
 FOREIGN KEY ("orderId") REFERENCES "Order"(id) ON DELETE CASCADE ON UPDATE CASCADE,
 FOREIGN KEY ("orderItemId") REFERENCES "OrderItem"(id) ON DELETE CASCADE ON UPDATE CASCADE,
 FOREIGN KEY ("recipeId","cafeId") REFERENCES "Recipe"(id,"cafeId") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "OrderConsumption_cafeId_consumedAt_idx" ON "OrderConsumption"("cafeId","consumedAt");
CREATE INDEX "OrderConsumption_cafeId_branchId_consumedAt_idx" ON "OrderConsumption"("cafeId","branchId","consumedAt");
CREATE TABLE "IngredientConsumption" (
 id TEXT PRIMARY KEY, "cafeId" TEXT NOT NULL REFERENCES "Cafe" ON DELETE CASCADE ON UPDATE CASCADE,
 "consumptionId" TEXT NOT NULL, "ingredientId" TEXT NOT NULL, "ingredientName" TEXT NOT NULL,
 unit "InventoryUnit" NOT NULL, quantity DECIMAL(18,4) NOT NULL, "unitCost" DECIMAL(14,4) NOT NULL DEFAULT 0,
 "totalCost" DECIMAL(14,4) NOT NULL DEFAULT 0, "movementId" TEXT UNIQUE, "batchAllocations" JSONB NOT NULL DEFAULT '[]',
 FOREIGN KEY ("consumptionId","cafeId") REFERENCES "OrderConsumption"(id,"cafeId") ON DELETE CASCADE ON UPDATE CASCADE,
 FOREIGN KEY ("ingredientId","cafeId") REFERENCES "Ingredient"(id,"cafeId") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "IngredientConsumption_cafeId_ingredientId_consumptionId_idx" ON "IngredientConsumption"("cafeId","ingredientId","consumptionId");
CREATE TABLE "WasteRecord" (
 id TEXT PRIMARY KEY, "cafeId" TEXT NOT NULL REFERENCES "Cafe" ON DELETE CASCADE ON UPDATE CASCADE,
 "branchId" TEXT NOT NULL, "ingredientId" TEXT NOT NULL, "batchId" TEXT, quantity DECIMAL(18,4) NOT NULL,
 unit "InventoryUnit" NOT NULL, "baseQuantity" DECIMAL(18,4) NOT NULL, reason "WasteReason" NOT NULL,
 description TEXT NOT NULL DEFAULT '', "evidenceUrl" TEXT NOT NULL DEFAULT '', "userId" TEXT NOT NULL,
 "movementId" TEXT UNIQUE, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 FOREIGN KEY ("branchId","cafeId") REFERENCES "Branch"(id,"cafeId") ON DELETE RESTRICT ON UPDATE CASCADE,
 FOREIGN KEY ("ingredientId","cafeId") REFERENCES "Ingredient"(id,"cafeId") ON DELETE RESTRICT ON UPDATE CASCADE,
 FOREIGN KEY ("batchId","cafeId") REFERENCES "StockBatch"(id,"cafeId") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "WasteRecord_cafeId_branchId_createdAt_idx" ON "WasteRecord"("cafeId","branchId","createdAt");
CREATE INDEX "WasteRecord_cafeId_ingredientId_createdAt_idx" ON "WasteRecord"("cafeId","ingredientId","createdAt");

CREATE TABLE "PurchaseOrder" (
 id TEXT PRIMARY KEY, "cafeId" TEXT NOT NULL REFERENCES "Cafe" ON DELETE CASCADE ON UPDATE CASCADE,
 "branchId" TEXT NOT NULL, "supplierId" TEXT NOT NULL, number TEXT NOT NULL, status "PurchaseOrderStatus" NOT NULL DEFAULT 'DRAFT',
 currency TEXT NOT NULL, "expectedDate" TIMESTAMP(3), notes TEXT NOT NULL DEFAULT '', "createdBy" TEXT NOT NULL,
 "submittedAt" TIMESTAMP(3), "approvedBy" TEXT, "approvedAt" TIMESTAMP(3), "orderedAt" TIMESTAMP(3),
 "cancelledAt" TIMESTAMP(3), "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 UNIQUE(id,"cafeId"), UNIQUE("cafeId",number),
 FOREIGN KEY ("branchId","cafeId") REFERENCES "Branch"(id,"cafeId") ON DELETE RESTRICT ON UPDATE CASCADE,
 FOREIGN KEY ("supplierId","cafeId") REFERENCES "Supplier"(id,"cafeId") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "PurchaseOrder_cafeId_branchId_status_idx" ON "PurchaseOrder"("cafeId","branchId",status);
CREATE INDEX "PurchaseOrder_cafeId_supplierId_createdAt_idx" ON "PurchaseOrder"("cafeId","supplierId","createdAt");
CREATE TABLE "PurchaseOrderLine" (
 id TEXT PRIMARY KEY, "cafeId" TEXT NOT NULL REFERENCES "Cafe" ON DELETE CASCADE ON UPDATE CASCADE,
 "purchaseOrderId" TEXT NOT NULL, "ingredientId" TEXT NOT NULL, quantity DECIMAL(18,4) NOT NULL,
 unit "InventoryUnit" NOT NULL, "baseQuantity" DECIMAL(18,4) NOT NULL, "receivedBase" DECIMAL(18,4) NOT NULL DEFAULT 0,
 "expectedUnitCost" DECIMAL(14,4) NOT NULL, "expectedBaseCost" DECIMAL(14,4) NOT NULL, note TEXT NOT NULL DEFAULT '',
 UNIQUE(id,"cafeId"),
 FOREIGN KEY ("purchaseOrderId","cafeId") REFERENCES "PurchaseOrder"(id,"cafeId") ON DELETE CASCADE ON UPDATE CASCADE,
 FOREIGN KEY ("ingredientId","cafeId") REFERENCES "Ingredient"(id,"cafeId") ON DELETE RESTRICT ON UPDATE CASCADE,
 CHECK (quantity>0 AND "baseQuantity">0 AND "receivedBase">=0 AND "receivedBase"<="baseQuantity" AND "expectedUnitCost">=0)
);
CREATE INDEX "PurchaseOrderLine_cafeId_ingredientId_idx" ON "PurchaseOrderLine"("cafeId","ingredientId");
CREATE TABLE "PurchaseReceipt" (
 id TEXT PRIMARY KEY, "cafeId" TEXT NOT NULL REFERENCES "Cafe" ON DELETE CASCADE ON UPDATE CASCADE,
 "purchaseOrderId" TEXT NOT NULL, "branchId" TEXT NOT NULL, "supplierId" TEXT NOT NULL, "requestId" TEXT NOT NULL,
 "requestHash" TEXT NOT NULL, note TEXT NOT NULL DEFAULT '', "receivedBy" TEXT NOT NULL,
 "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE("cafeId","requestId"), UNIQUE(id,"cafeId"),
 FOREIGN KEY ("purchaseOrderId","cafeId") REFERENCES "PurchaseOrder"(id,"cafeId") ON DELETE CASCADE ON UPDATE CASCADE,
 FOREIGN KEY ("branchId","cafeId") REFERENCES "Branch"(id,"cafeId") ON DELETE RESTRICT ON UPDATE CASCADE,
 FOREIGN KEY ("supplierId","cafeId") REFERENCES "Supplier"(id,"cafeId") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "PurchaseReceipt_cafeId_purchaseOrderId_idx" ON "PurchaseReceipt"("cafeId","purchaseOrderId");
CREATE TABLE "PurchaseReceiptLine" (
 id TEXT PRIMARY KEY, "cafeId" TEXT NOT NULL REFERENCES "Cafe" ON DELETE CASCADE ON UPDATE CASCADE,
 "receiptId" TEXT NOT NULL, "purchaseOrderLineId" TEXT NOT NULL, "ingredientId" TEXT NOT NULL,
 quantity DECIMAL(18,4) NOT NULL, unit "InventoryUnit" NOT NULL, "baseQuantity" DECIMAL(18,4) NOT NULL,
 "unitCost" DECIMAL(14,4) NOT NULL, "baseUnitCost" DECIMAL(14,4) NOT NULL, "batchId" TEXT UNIQUE, note TEXT NOT NULL DEFAULT '',
 UNIQUE("batchId","cafeId"),
 FOREIGN KEY ("receiptId","cafeId") REFERENCES "PurchaseReceipt"(id,"cafeId") ON DELETE CASCADE ON UPDATE CASCADE,
 FOREIGN KEY ("purchaseOrderLineId","cafeId") REFERENCES "PurchaseOrderLine"(id,"cafeId") ON DELETE RESTRICT ON UPDATE CASCADE,
 FOREIGN KEY ("ingredientId","cafeId") REFERENCES "Ingredient"(id,"cafeId") ON DELETE RESTRICT ON UPDATE CASCADE,
 FOREIGN KEY ("batchId","cafeId") REFERENCES "StockBatch"(id,"cafeId") ON DELETE RESTRICT ON UPDATE CASCADE,
 CHECK (quantity>0 AND "baseQuantity">0 AND "unitCost">=0)
);
CREATE INDEX "PurchaseReceiptLine_cafeId_ingredientId_idx" ON "PurchaseReceiptLine"("cafeId","ingredientId");

CREATE TABLE "StockTransfer" (
 id TEXT PRIMARY KEY, "cafeId" TEXT NOT NULL REFERENCES "Cafe" ON DELETE CASCADE ON UPDATE CASCADE,
 number TEXT NOT NULL, "fromBranchId" TEXT NOT NULL, "toBranchId" TEXT NOT NULL,
 status "TransferStatus" NOT NULL DEFAULT 'PENDING', notes TEXT NOT NULL DEFAULT '', "createdBy" TEXT NOT NULL,
 "approvedBy" TEXT, "approvedAt" TIMESTAMP(3), "dispatchedBy" TEXT, "dispatchedAt" TIMESTAMP(3),
 "receivedBy" TEXT, "receivedAt" TIMESTAMP(3), "closedAt" TIMESTAMP(3), "rejectedBy" TEXT, "rejectedAt" TIMESTAMP(3),
 "rejectReason" TEXT NOT NULL DEFAULT '', "cancelledBy" TEXT, "cancelledAt" TIMESTAMP(3),
 "cancelReason" TEXT NOT NULL DEFAULT '', "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMP(3) NOT NULL, UNIQUE(id,"cafeId"), UNIQUE("cafeId",number),
 FOREIGN KEY ("fromBranchId","cafeId") REFERENCES "Branch"(id,"cafeId") ON DELETE RESTRICT ON UPDATE CASCADE,
 FOREIGN KEY ("toBranchId","cafeId") REFERENCES "Branch"(id,"cafeId") ON DELETE RESTRICT ON UPDATE CASCADE,
 CHECK ("fromBranchId"<>"toBranchId")
);
CREATE INDEX "StockTransfer_cafeId_fromBranchId_status_idx" ON "StockTransfer"("cafeId","fromBranchId",status);
CREATE INDEX "StockTransfer_cafeId_toBranchId_status_idx" ON "StockTransfer"("cafeId","toBranchId",status);
CREATE TABLE "StockTransferLine" (
 id TEXT PRIMARY KEY, "cafeId" TEXT NOT NULL REFERENCES "Cafe" ON DELETE CASCADE ON UPDATE CASCADE,
 "transferId" TEXT NOT NULL, "branchId" TEXT NOT NULL, "ingredientId" TEXT NOT NULL,
 quantity DECIMAL(18,4) NOT NULL, unit "InventoryUnit" NOT NULL, "baseQuantity" DECIMAL(18,4) NOT NULL,
 "receivedBase" DECIMAL(18,4) NOT NULL DEFAULT 0, "unitCost" DECIMAL(14,4) NOT NULL DEFAULT 0, UNIQUE(id,"cafeId"),
 FOREIGN KEY ("transferId","cafeId") REFERENCES "StockTransfer"(id,"cafeId") ON DELETE CASCADE ON UPDATE CASCADE,
 FOREIGN KEY ("branchId","cafeId") REFERENCES "Branch"(id,"cafeId") ON DELETE RESTRICT ON UPDATE CASCADE,
 FOREIGN KEY ("ingredientId","cafeId") REFERENCES "Ingredient"(id,"cafeId") ON DELETE RESTRICT ON UPDATE CASCADE,
 CHECK (quantity>0 AND "baseQuantity">0 AND "receivedBase">=0 AND "receivedBase"<="baseQuantity")
);
CREATE INDEX "StockTransferLine_cafeId_ingredientId_idx" ON "StockTransferLine"("cafeId","ingredientId");
CREATE TABLE "StockTransferReceipt" (
 id TEXT PRIMARY KEY, "cafeId" TEXT NOT NULL REFERENCES "Cafe" ON DELETE CASCADE ON UPDATE CASCADE,
 "transferId" TEXT NOT NULL, "branchId" TEXT NOT NULL, "requestId" TEXT NOT NULL, "requestHash" TEXT NOT NULL,
 note TEXT NOT NULL DEFAULT '', "receivedBy" TEXT NOT NULL, "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 UNIQUE("cafeId","requestId"), UNIQUE(id,"cafeId"),
 FOREIGN KEY ("transferId","cafeId") REFERENCES "StockTransfer"(id,"cafeId") ON DELETE CASCADE ON UPDATE CASCADE,
 FOREIGN KEY ("branchId","cafeId") REFERENCES "Branch"(id,"cafeId") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "StockTransferReceipt_cafeId_transferId_idx" ON "StockTransferReceipt"("cafeId","transferId");
CREATE TABLE "StockTransferReceiptLine" (
 id TEXT PRIMARY KEY, "cafeId" TEXT NOT NULL REFERENCES "Cafe" ON DELETE CASCADE ON UPDATE CASCADE,
 "receiptId" TEXT NOT NULL, "transferLineId" TEXT NOT NULL, "branchId" TEXT NOT NULL, "ingredientId" TEXT NOT NULL,
 "baseQuantity" DECIMAL(18,4) NOT NULL, "unitCost" DECIMAL(14,4) NOT NULL DEFAULT 0, "batchId" TEXT, note TEXT NOT NULL DEFAULT '',
 FOREIGN KEY ("receiptId","cafeId") REFERENCES "StockTransferReceipt"(id,"cafeId") ON DELETE CASCADE ON UPDATE CASCADE,
 FOREIGN KEY ("transferLineId","cafeId") REFERENCES "StockTransferLine"(id,"cafeId") ON DELETE RESTRICT ON UPDATE CASCADE,
 FOREIGN KEY ("branchId","cafeId") REFERENCES "Branch"(id,"cafeId") ON DELETE RESTRICT ON UPDATE CASCADE,
 FOREIGN KEY ("ingredientId","cafeId") REFERENCES "Ingredient"(id,"cafeId") ON DELETE RESTRICT ON UPDATE CASCADE,
 FOREIGN KEY ("batchId","cafeId") REFERENCES "StockBatch"(id,"cafeId") ON DELETE RESTRICT ON UPDATE CASCADE,
 CHECK ("baseQuantity">0)
);
CREATE INDEX "StockTransferReceiptLine_cafeId_transferLineId_idx" ON "StockTransferReceiptLine"("cafeId","transferLineId");

CREATE TABLE "InventorySettings" (
 "cafeId" TEXT PRIMARY KEY REFERENCES "Cafe" ON DELETE CASCADE ON UPDATE CASCADE,
 "negativeStockPolicy" "NegativeStockPolicy" NOT NULL DEFAULT 'BLOCK', "expiryAlertDays" INTEGER NOT NULL DEFAULT 3,
 "updatedAt" TIMESTAMP(3) NOT NULL, CHECK ("expiryAlertDays">=0 AND "expiryAlertDays"<=365)
);
CREATE TABLE "InventoryAlert" (
 id TEXT PRIMARY KEY, "cafeId" TEXT NOT NULL REFERENCES "Cafe" ON DELETE CASCADE ON UPDATE CASCADE,
 "branchId" TEXT, "ingredientId" TEXT, type "AlertType" NOT NULL, severity "AlertSeverity" NOT NULL,
 "dedupeKey" TEXT NOT NULL, title TEXT NOT NULL, detail TEXT NOT NULL DEFAULT '', "referenceType" TEXT, "referenceId" TEXT,
 "acknowledgedBy" TEXT, "acknowledgedAt" TIMESTAMP(3), "resolvedAt" TIMESTAMP(3),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL, UNIQUE("cafeId","dedupeKey"),
 FOREIGN KEY ("branchId","cafeId") REFERENCES "Branch"(id,"cafeId") ON DELETE RESTRICT ON UPDATE CASCADE,
 FOREIGN KEY ("ingredientId","cafeId") REFERENCES "Ingredient"(id,"cafeId") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "InventoryAlert_cafeId_branchId_resolvedAt_idx" ON "InventoryAlert"("cafeId","branchId","resolvedAt");
CREATE INDEX "InventoryAlert_cafeId_type_resolvedAt_idx" ON "InventoryAlert"("cafeId",type,"resolvedAt");
CREATE TABLE "InventoryOperation" (
 id TEXT PRIMARY KEY, "cafeId" TEXT NOT NULL REFERENCES "Cafe" ON DELETE CASCADE ON UPDATE CASCADE,
 "requestId" TEXT NOT NULL, operation TEXT NOT NULL, "requestHash" TEXT NOT NULL, "resultId" TEXT NOT NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE("cafeId","requestId")
);
CREATE INDEX "InventoryOperation_cafeId_createdAt_idx" ON "InventoryOperation"("cafeId","createdAt");
CREATE TABLE "Sequence" ("cafeId" TEXT NOT NULL REFERENCES "Cafe" ON DELETE CASCADE ON UPDATE CASCADE, kind TEXT NOT NULL, value INTEGER NOT NULL, PRIMARY KEY("cafeId",kind));
-- Immutable ledger and posted historical records.
CREATE OR REPLACE FUNCTION inventory_immutable() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'immutable inventory history'; END $$;
CREATE TRIGGER "StockMovement_immutable" BEFORE UPDATE OR DELETE ON "StockMovement" FOR EACH ROW EXECUTE FUNCTION inventory_immutable();
CREATE TRIGGER "OrderConsumption_immutable" BEFORE UPDATE OR DELETE ON "OrderConsumption" FOR EACH ROW EXECUTE FUNCTION inventory_immutable();
CREATE TRIGGER "IngredientConsumption_immutable" BEFORE UPDATE OR DELETE ON "IngredientConsumption" FOR EACH ROW EXECUTE FUNCTION inventory_immutable();
CREATE TRIGGER "RecipeLine_immutable" BEFORE UPDATE OR DELETE ON "RecipeLine" FOR EACH ROW EXECUTE FUNCTION inventory_immutable();
CREATE TRIGGER "WasteRecord_immutable" BEFORE UPDATE OR DELETE ON "WasteRecord" FOR EACH ROW EXECUTE FUNCTION inventory_immutable();
CREATE TRIGGER "PurchaseReceipt_immutable" BEFORE UPDATE OR DELETE ON "PurchaseReceipt" FOR EACH ROW EXECUTE FUNCTION inventory_immutable();
CREATE TRIGGER "PurchaseReceiptLine_immutable" BEFORE UPDATE OR DELETE ON "PurchaseReceiptLine" FOR EACH ROW EXECUTE FUNCTION inventory_immutable();
CREATE TRIGGER "StockTransferReceipt_immutable" BEFORE UPDATE OR DELETE ON "StockTransferReceipt" FOR EACH ROW EXECUTE FUNCTION inventory_immutable();
CREATE TRIGGER "StockTransferReceiptLine_immutable" BEFORE UPDATE OR DELETE ON "StockTransferReceiptLine" FOR EACH ROW EXECUTE FUNCTION inventory_immutable();
COMMIT;
