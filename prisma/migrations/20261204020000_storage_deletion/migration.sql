CREATE TABLE "StorageDeletion" (
  path TEXT PRIMARY KEY,
  attempts INTEGER NOT NULL DEFAULT 0,
  "availableAt" TIMESTAMPTZ(3) NOT NULL DEFAULT NOW()
);
CREATE INDEX "StorageDeletion_availableAt_idx" ON "StorageDeletion"("availableAt");
ALTER TABLE "StorageDeletion" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON "StorageDeletion" FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN
    REVOKE ALL ON "StorageDeletion" FROM anon;
  END IF;
  IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN
    REVOKE ALL ON "StorageDeletion" FROM authenticated;
  END IF;
END $$;
