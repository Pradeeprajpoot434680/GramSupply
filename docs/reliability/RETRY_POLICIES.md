# Retry policies

Email and storage start with eight attempts. Each transient failure schedules exponential backoff with jitter, capped at two hours. A Resend retry hint extends the delay up to one day. Most HTTP 4xx email responses are terminal. Timeouts, rate limiting and ambiguous delivery outcomes use the same queued item and provider identity.

The Razorpay client uses cancellable HTTP and does not retry external writes internally. Existing checkout database retries apply only to database work. [Transaction isolation](../database/TRANSACTION_ISOLATION.md)
