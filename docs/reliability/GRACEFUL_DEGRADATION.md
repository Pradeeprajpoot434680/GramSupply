# Graceful degradation

Queue outages delay asynchronous mail and storage cleanup. In-app notifications remain durable. Synchronous OTP may be unavailable during a mail outage. Payment setup exposes a safe unconfirmed-state message and preserves the provider receipt. COD is available only where the existing configuration and checkout rules permit it. Database-backed writes require a working database.
