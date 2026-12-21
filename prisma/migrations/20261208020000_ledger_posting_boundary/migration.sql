BEGIN;

-- Existing journals receive the migration transaction's identity. Their lines
-- remain sealed for every later writer.
ALTER TABLE "LedgerTransaction"
  ADD COLUMN "postingXid" xid8 NOT NULL DEFAULT pg_current_xact_id();

CREATE FUNCTION public.gramsupply_ledger_posting_boundary()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM public."LedgerTransaction"
    WHERE id = NEW."transactionId" AND "postingXid" = pg_current_xact_id()
  ) THEN
    RAISE EXCEPTION 'Ledger entries must be inserted with their journal'
      USING ERRCODE = '23514';
  END IF;
  RETURN NEW;
END;
$$;

CREATE TRIGGER ledger_entry_posting_boundary
BEFORE INSERT ON "LedgerEntry"
FOR EACH ROW EXECUTE FUNCTION public.gramsupply_ledger_posting_boundary();

CREATE FUNCTION public.gramsupply_ledger_posting_stamp()
RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  NEW."postingXid" := pg_current_xact_id();
  RETURN NEW;
END;
$$;

CREATE TRIGGER ledger_transaction_posting_stamp
BEFORE INSERT ON "LedgerTransaction"
FOR EACH ROW EXECUTE FUNCTION public.gramsupply_ledger_posting_stamp();

COMMIT;
