ALTER TABLE "User" ADD COLUMN "passwordVersion" INTEGER NOT NULL DEFAULT 0;
ALTER TABLE "LoginChallenge" ADD COLUMN "passwordVersion" INTEGER NOT NULL DEFAULT 0;
CREATE TABLE "AccountToken" (
  id TEXT PRIMARY KEY,
  "userId" UUID NOT NULL REFERENCES "User"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  purpose TEXT NOT NULL CHECK (purpose IN ('VERIFY_EMAIL','RESET_PASSWORD')),
  "expiresAt" TIMESTAMPTZ(3) NOT NULL,
  UNIQUE ("userId", purpose)
);
CREATE INDEX "AccountToken_expiresAt_idx" ON "AccountToken"("expiresAt");
CREATE TABLE "EmailOutbox" (
  id UUID PRIMARY KEY,
  "userId" UUID NOT NULL REFERENCES "User"(id) ON DELETE CASCADE ON UPDATE CASCADE,
  subject TEXT NOT NULL,
  body TEXT NOT NULL,
  "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT NOW(),
  "availableAt" TIMESTAMPTZ(3) NOT NULL DEFAULT NOW(),
  "sentAt" TIMESTAMPTZ(3),
  attempts INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX "EmailOutbox_availableAt_idx" ON "EmailOutbox"("availableAt");
DO $$
DECLARE name TEXT;
BEGIN
  FOREACH name IN ARRAY ARRAY['AccountToken', 'EmailOutbox'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', name);
    EXECUTE format('REVOKE ALL ON TABLE %I FROM PUBLIC', name);
    IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='anon') THEN
      EXECUTE format('REVOKE ALL ON TABLE %I FROM anon', name);
    END IF;
    IF EXISTS(SELECT 1 FROM pg_roles WHERE rolname='authenticated') THEN
      EXECUTE format('REVOKE ALL ON TABLE %I FROM authenticated', name);
    END IF;
  END LOOP;
END $$;
