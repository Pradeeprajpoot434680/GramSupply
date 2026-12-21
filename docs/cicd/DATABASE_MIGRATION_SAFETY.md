# Database migration safety

Run committed migrations using the approved direct connection after backup and restore evidence. Use Prisma migration locking and one migration owner. The app rollback does not undo schema changes. Consult the [consistency audit](../database/DATABASE_CONSISTENCY_AUDIT.md).
