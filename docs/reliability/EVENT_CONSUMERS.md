# Event consumers

The email consumer checks account status, active recovery tokens and delivery offer relevance. Successful dispatch, terminal rejection and discard clear message bodies. The storage consumer rechecks all owning tables before deleting and tolerates repeated cleanup. Completions and failures require a current lease and claim generation.

Delivery is at least once. Resend receives the same idempotency key on repeats, and SMTP receives a stable Message-ID. SMTP acceptance cannot guarantee deduplication.
