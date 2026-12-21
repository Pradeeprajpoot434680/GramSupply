# Financial reconciliation

Open Admin → Finance → Reconciliation or run `pnpm jobs:delivery`. The job reports ledger discrepancies, stale partner locations, expired verification records, released settlement holds and dispatch work. PostgreSQL checks each ledger transaction at commit. In local development, use the settlement simulator to exercise pending, failed, completed or cancelled outcomes.

Reconciliation compares delivery earnings and seller payables to delivered records, verifies settlement item sums, and checks COD collections against payment totals. Approved operational expenses create balanced adjustment entries with an audit reason. Reversals preserve and offset the original entries.
