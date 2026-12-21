BEGIN;

CREATE TABLE "CatalogCacheRevision" (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  revision UUID NOT NULL DEFAULT gen_random_uuid()
);
INSERT INTO "CatalogCacheRevision" (id) VALUES (1);

ALTER TABLE "CatalogCacheRevision" ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON "CatalogCacheRevision" FROM PUBLIC;
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon') THEN
    REVOKE ALL ON "CatalogCacheRevision" FROM anon;
  END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated') THEN
    REVOKE ALL ON "CatalogCacheRevision" FROM authenticated;
  END IF;
END $$;

CREATE FUNCTION public.gramsupply_category_cache_revision()
RETURNS trigger LANGUAGE plpgsql SET search_path = pg_catalog, public AS $$
BEGIN
  UPDATE public."CatalogCacheRevision" SET revision = gen_random_uuid() WHERE id = 1;
  RETURN NULL;
END;
$$;

CREATE TRIGGER category_cache_revision
AFTER INSERT OR UPDATE OR DELETE OR TRUNCATE ON "Category"
FOR EACH STATEMENT EXECUTE FUNCTION public.gramsupply_category_cache_revision();

COMMIT;
