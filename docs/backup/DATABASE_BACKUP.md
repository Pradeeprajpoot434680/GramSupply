# Database Backup

Set `BACKUP_DATABASE_URL` to the explicitly selected local source, `BACKUP_DIR` to a private directory and `BACKUP_KEY_HEX` through a secret store. Use PostgreSQL client tools compatible with the source major version. In an authorized quiet window run `pnpm backup:database --consistent-window` or `pnpm backup:all --consistent-window`. Record the ID, run `pnpm backup:verify ID` and check `pnpm backup:list`. For hosted PostgreSQL, document the snapshot/PITR retention and restore to a separate project before accepting the provider configuration.
