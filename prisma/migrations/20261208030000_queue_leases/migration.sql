BEGIN;
ALTER TABLE "EmailOutbox"
  ADD COLUMN "leaseUntil" TIMESTAMPTZ(3),
  ADD COLUMN "deadAt" TIMESTAMPTZ(3),
  ADD COLUMN "discardedAt" TIMESTAMPTZ(3),
  ADD COLUMN "failureCode" TEXT,
  ADD COLUMN "accountTokenId" TEXT,
  ADD CONSTRAINT email_outbox_nonnegative_attempts CHECK (attempts >= 0);
ALTER TABLE "StorageDeletion"
  ADD COLUMN "leaseUntil" TIMESTAMPTZ(3),
  ADD COLUMN "deadAt" TIMESTAMPTZ(3),
  ADD COLUMN "failureCode" TEXT,
  ADD COLUMN "attemptLimit" INTEGER NOT NULL DEFAULT 8 CHECK ("attemptLimit" >= 8),
  ADD CONSTRAINT storage_deletion_nonnegative_attempts CHECK (attempts >= 0);

UPDATE "EmailOutbox" SET "deadAt" = NOW(), "failureCode" = 'DELIVERY_UNCONFIRMED', body = ''
WHERE "sentAt" IS NULL AND attempts >= 8;
UPDATE "StorageDeletion" SET "deadAt" = NOW(), "failureCode" = 'STORAGE_UNAVAILABLE'
WHERE attempts >= 8;

CREATE INDEX email_outbox_due ON "EmailOutbox" ("availableAt", id)
  WHERE "sentAt" IS NULL AND "discardedAt" IS NULL AND "deadAt" IS NULL;
CREATE INDEX storage_deletion_due ON "StorageDeletion" ("availableAt", path)
  WHERE "deadAt" IS NULL;
CREATE INDEX email_outbox_dead ON "EmailOutbox" ("deadAt" DESC, id) WHERE "deadAt" IS NOT NULL;
CREATE INDEX storage_deletion_dead ON "StorageDeletion" ("deadAt" DESC, path) WHERE "deadAt" IS NOT NULL;
COMMIT;
