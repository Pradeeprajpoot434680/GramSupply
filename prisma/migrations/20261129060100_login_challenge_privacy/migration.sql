ALTER TABLE "LoginChallenge" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE "LoginChallenge" FROM PUBLIC;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON TABLE "LoginChallenge" FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON TABLE "LoginChallenge" FROM authenticated;
  END IF;
END $$;
