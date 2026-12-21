# Database Restore

Create an empty, isolated local database named `gramsupply_restore_*` on a matching PostgreSQL/PostGIS major version. Set `RESTORE_DATABASE_URL` and authenticate the entire bundle with `pnpm backup:verify ID`. Run `pnpm restore:database ID --confirm-target DATABASE`. The restore rejects populated public schemas and restores atomically. For a hosted incident, first restore into a fresh private project through the provider, verify roles, extensions, migrations and restored records, then cut over with owner approval.
