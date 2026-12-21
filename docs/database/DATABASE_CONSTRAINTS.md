# Database constraints

The ledger migration adds a PostgreSQL transaction stamp to journal headers. The database overwrites it at insert and permits each line only in the transaction that created its journal. Existing deferred balance and immutable history triggers remain active. The migration assigns metadata to existing headers while preserving their financial values. It introduces no new unique index.

Existing SQL migrations provide stock bounds and generated sellable stock, monetary checks, PostGIS eligibility, partial uniqueness for live delivery and settlement records, and RLS. Historical commerce foreign keys restrict deletion. Run the read-only consistency report against the authorized target and schedule the ledger DDL during a migration window. [Database guide](../DATABASE.md)
