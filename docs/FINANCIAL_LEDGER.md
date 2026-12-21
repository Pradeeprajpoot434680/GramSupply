# Financial ledger

A ledger transaction holds one or more debit and credit entries. Positive one-sided entries, append-only records, deferred balance checks and unique business references protect the operational ledger. Funding posts customer clearing or COD receivable against seller payable and deferred delivery revenue. Delivery recognizes deferred revenue and posts courier expense and payable. A refund records its obligation before settlement, and a processed refund debits that obligation. Payment provider fees, settlements and cash remittance have separate clearing postings.

Phase 5 reconstructs opening entries from persisted Phase 4 allocations, refund records and recorded provider fees. Ledgers use exact INR Decimal values. They support internal operations and reconciliation and require accounting and tax review before production use.

The posting service arbitrates concurrent writes on the journal reference and compares exact lines on replay. PostgreSQL accepts journal lines only in the transaction that created their header. See [Phase 9 database constraints](database/DATABASE_CONSTRAINTS.md).
