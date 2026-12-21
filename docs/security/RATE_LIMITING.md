# Rate limiting

PostgreSQL fixed windows use atomic upserts. Auth counters HMAC the scoped key. Operational counters hash scoped actor keys. Login allows 80 requests per source and 10 per normalized account per 15 minutes. OTP sends allow five per account per 15 minutes. Checkout, refund, payment initialization, support, verification and image uploads use limits at their service boundaries. Shared HTTP responses report the remaining window via `Retry-After`.

On Vercel the app accepts a single valid IP from the platform-specific forwarding header. Requests with a missing or malformed value share a fallback bucket. Other deployments share a login source bucket and should configure edge enforcement. Only trust the platform header behind an edge verified to set it. Hosted rate limiting and edge behavior remain pending verification.
