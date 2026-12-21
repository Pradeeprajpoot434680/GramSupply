# Dead letter queue

Administrators can open `/admin/operations/dead-letter` from scheduled job history. The page reports unresolved counts, oldest age, attempts and sanitized categories. It omits addresses, email bodies, storage paths and provider payloads. It supports audited storage requeue with a reason while retaining original identity. An email dead letter is terminal. Request a new account link through the account flow if needed.

Terminal mail is retained for 30 days from its outcome. Storage dead letters await operator investigation or successful retry.
