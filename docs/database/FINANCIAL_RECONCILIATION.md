# Financial reconciliation

Run `pnpm db:check-consistency` for the configured authorized database. It reports inventory drift and the existing finance reconciliation findings for journals, COD collections, delivery earnings, seller payables and settlement items. Both reports cap results at 100 rows and exit nonzero on discrepancies. The command runs both queries in one read-only Repeatable Read transaction and applies no correction.

Provider reconciliation remains in the scheduled jobs documented in [Financial reconciliation](../FINANCIAL_RECONCILIATION.md). Durable discrepancy lifecycle and provider reports in staging remain pending.
