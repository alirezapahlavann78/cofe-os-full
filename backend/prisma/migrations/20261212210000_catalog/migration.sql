BEGIN;
CREATE TYPE "OrderChannel" AS ENUM ('COUNTER','DINE_IN','TAKEAWAY','ONLINE');
CREATE TABLE "Category" (
 id TEXT PRIMARY KEY, "cafeId" TEXT NOT NULL REFERENCES "Cafe" ON DELETE RESTRICT ON UPDATE CASCADE,
 name TEXT NOT NULL, english TEXT NOT NULL DEFAULT '', description TEXT NOT NULL DEFAULT '', "imageUrl" TEXT NOT NULL DEFAULT '',
 visible BOOLEAN NOT NULL DEFAULT true, compact BOOLEAN NOT NULL DEFAULT false, archived BOOLEAN NOT NULL DEFAULT false,
 "sortOrder" INTEGER NOT NULL DEFAULT 0, UNIQUE(id,"cafeId"), UNIQUE("cafeId",name)
);
ALTER TABLE "Product" ADD "categoryId" TEXT, ADD currency TEXT, ADD sku TEXT,
 ADD gallery TEXT[] NOT NULL DEFAULT '{}', ADD tags TEXT[] NOT NULL DEFAULT '{}',
 ADD "isActive" BOOLEAN NOT NULL DEFAULT true, ADD featured BOOLEAN NOT NULL DEFAULT false,
 ADD UNIQUE(id,"cafeId"), ADD UNIQUE("cafeId",sku),
 ADD FOREIGN KEY ("categoryId","cafeId") REFERENCES "Category"(id,"cafeId") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "Product_cafeId_categoryId_sortOrder_idx" ON "Product"("cafeId","categoryId","sortOrder");
CREATE TABLE "Variant" (
 id TEXT PRIMARY KEY,"cafeId" TEXT NOT NULL,"productId" TEXT NOT NULL,name TEXT NOT NULL,sku TEXT,
 price DECIMAL(10,2) NOT NULL CHECK(price>=0), "isAvailable" BOOLEAN NOT NULL DEFAULT true,"sortOrder" INTEGER NOT NULL DEFAULT 0,
 UNIQUE("productId",name), UNIQUE("cafeId",sku),
 FOREIGN KEY ("productId","cafeId") REFERENCES "Product"(id,"cafeId") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE TABLE "ModifierGroup" (
 id TEXT PRIMARY KEY,"cafeId" TEXT NOT NULL REFERENCES "Cafe" ON DELETE RESTRICT ON UPDATE CASCADE,
 name TEXT NOT NULL,currency TEXT NOT NULL,min INTEGER NOT NULL,max INTEGER NOT NULL CHECK(max>=min AND min>=0 AND max>=1),
 "isAvailable" BOOLEAN NOT NULL DEFAULT true,"sortOrder" INTEGER NOT NULL DEFAULT 0, UNIQUE(id,"cafeId"), UNIQUE("cafeId",name)
);
CREATE TABLE "ModifierOption" (
 id TEXT PRIMARY KEY,"cafeId" TEXT NOT NULL,"groupId" TEXT NOT NULL,name TEXT NOT NULL,
 price DECIMAL(10,2) NOT NULL CHECK(price>=0),"isAvailable" BOOLEAN NOT NULL DEFAULT true,"sortOrder" INTEGER NOT NULL DEFAULT 0,
 UNIQUE("groupId",name), FOREIGN KEY ("groupId","cafeId") REFERENCES "ModifierGroup"(id,"cafeId") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE TABLE "ProductGroup" (
 "cafeId" TEXT NOT NULL,"productId" TEXT NOT NULL,"groupId" TEXT NOT NULL,PRIMARY KEY("cafeId","productId","groupId"),
 FOREIGN KEY ("productId","cafeId") REFERENCES "Product"(id,"cafeId") ON DELETE RESTRICT ON UPDATE CASCADE,
 FOREIGN KEY ("groupId","cafeId") REFERENCES "ModifierGroup"(id,"cafeId") ON DELETE RESTRICT ON UPDATE CASCADE
);
CREATE INDEX "ProductGroup_cafeId_groupId_idx" ON "ProductGroup"("cafeId","groupId");
CREATE TABLE "CafeTable" (
 id TEXT PRIMARY KEY,"cafeId" TEXT NOT NULL REFERENCES "Cafe" ON DELETE RESTRICT ON UPDATE CASCADE,
 name TEXT NOT NULL,description TEXT NOT NULL DEFAULT '', section TEXT NOT NULL DEFAULT '',capacity INTEGER NOT NULL CHECK(capacity>0),
 "isActive" BOOLEAN NOT NULL DEFAULT true,"sortOrder" INTEGER NOT NULL DEFAULT 0,token TEXT UNIQUE, UNIQUE(id,"cafeId"),UNIQUE("cafeId",name)
);
ALTER TABLE "Order" ADD channel "OrderChannel", ADD "tableId" TEXT, ADD "tableName" TEXT, ADD "requestId" TEXT, ADD "requestHash" TEXT,
 ADD UNIQUE("cafeId","userId","requestId"),
 ADD CHECK ((channel IS NOT DISTINCT FROM 'DINE_IN') = ("tableId" IS NOT NULL)),
 ADD FOREIGN KEY ("tableId","cafeId") REFERENCES "CafeTable"(id,"cafeId") ON DELETE RESTRICT ON UPDATE CASCADE;
CREATE INDEX "Order_cafeId_tableId_status_idx" ON "Order"("cafeId","tableId",status);
-- SQL-only invariant: status transitions atomically release the table.
CREATE UNIQUE INDEX one_open_ticket ON "Order"("cafeId","tableId") WHERE "tableId" IS NOT NULL AND "deletedAt" IS NULL AND status NOT IN ('COMPLETED','CANCELLED','REJECTED');
ALTER TABLE "OrderItem" ADD note TEXT, ADD "variantSnapshot" JSONB;
COMMIT;
