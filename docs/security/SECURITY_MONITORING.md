# Security monitoring

Runtime logs record API failures, forbidden responses and throttles with request IDs where available. Auth throttles log an event category. These events exclude passwords, OTPs, emails, payment details and bearer values. Existing administrative action records and job history support investigation. See [Monitoring](../MONITORING.md).

Hosted log routing, aggregation, alert delivery, retention, and on-call ownership need configuration and test evidence. Per-account security events and a dedicated security feed remain open.
