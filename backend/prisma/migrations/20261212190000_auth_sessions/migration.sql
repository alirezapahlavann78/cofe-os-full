-- Refuse ambiguous legacy identities rather than choosing or merging records.
BEGIN;
CREATE UNIQUE INDEX "User_normalized_email_key" ON "User" (lower(btrim("email")));
ALTER TABLE "User" ADD COLUMN "isActive" BOOLEAN NOT NULL DEFAULT true;
-- Owners can supply contact and location details after onboarding.
ALTER TABLE "Cafe" ALTER COLUMN "address" DROP NOT NULL,
  ALTER COLUMN "latitude" DROP NOT NULL, ALTER COLUMN "longitude" DROP NOT NULL,
  ALTER COLUMN "phone" DROP NOT NULL;
CREATE TABLE "Session" (
  "id" TEXT PRIMARY KEY,
  "userId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  "refreshHash" TEXT NOT NULL,
  "expiresAt" TIMESTAMP(3) NOT NULL,
  "revokedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE UNIQUE INDEX "Session_refreshHash_key" ON "Session"("refreshHash");
CREATE INDEX "Session_userId_revokedAt_idx" ON "Session"("userId", "revokedAt");
CREATE INDEX "Session_expiresAt_idx" ON "Session"("expiresAt");
CREATE INDEX "Order_cafeId_createdAt_idx" ON "Order"("cafeId", "createdAt");
COMMIT;
