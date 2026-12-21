# Transaction isolation

Checkout confirmation, expiry and provider event application explicitly use Read Committed with row locks. The database-only transaction helper retries Prisma P2034 and raw PostgreSQL 40001 or 40P01. It attempts at most three times, uses exponential jitter and a ten-second retry budget, and logs retries without business payloads. Validation, ownership, insufficient stock and other permanent errors propagate directly.

Other interactive transactions use the configured PostgreSQL default and their domain locks. Provider calls stay outside the retryable callback. The reconciliation CLI uses a single read-only Repeatable Read transaction. A serialization abort regression test verifies the first attempt's writes roll back before the next begins.
