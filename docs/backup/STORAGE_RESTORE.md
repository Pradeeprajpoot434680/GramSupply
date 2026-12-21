# Storage Restore

Create an empty `gramsupply-restore-*` bucket on a dedicated loopback SeaweedFS target. Configure `RESTORE_STORAGE_ENDPOINT`, `RESTORE_STORAGE_BUCKET`, `RESTORE_STORAGE_ACCESS_KEY` and `RESTORE_STORAGE_SECRET_KEY`. Run `pnpm restore:storage ID --confirm-target BUCKET`. The tool verifies object contents after restore. If a combined drill fails partway, provision fresh isolated destinations for retry. For hosted storage, use a fresh private bucket and verify authorized reads before cutover.
