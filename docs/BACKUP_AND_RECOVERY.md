# Backup and recovery

Use PostgreSQL client tools matching the database major version. Send credentials through the environment or a secured connection profile. On local Docker, create a custom-format dump with `docker compose exec -T postgres pg_dump -U gramsupply -Fc DATABASE > backup.dump`. Restrict backup file permissions. Create a new empty restore database, then load with `docker compose exec -T postgres pg_restore --exit-on-error -U gramsupply -d RESTORE_DATABASE < backup.dump`.

Verify migration history, records, PostGIS, and finance reconciliation. Back up private objects separately and test referenced-object reads after restoring. Set the hosted recovery-point and recovery-time objectives, retention and encrypted storage before launch. Never restore over a live database as a smoke test.

The isolated final restore recovered nine migration records, four fictional accounts, nine stores, one ticket, three support messages and one job execution. RLS remained enabled on the checked support, review, payment and ledger tables.

A temporary non-owner role with explicit table-level SELECT grants saw zero restored tickets, messages and jobs under RLS. The role and its grants were rolled back.


## Phase 12.2 encrypted workflow

Use the encrypted workflow for new local backups and isolated restores. [Backup architecture](backup/BACKUP_ARCHITECTURE.md) · [Latest recovery drill](backup/RECOVERY_TEST_REPORT.md)
