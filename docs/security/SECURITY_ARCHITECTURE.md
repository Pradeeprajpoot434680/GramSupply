# Security architecture

```mermaid
flowchart TD
  Web[Browser] --> Edge[HTTPS edge in hosted environments]
  Mobile[Expo mobile client] --> Edge
  Edge --> App[Next.js routes and server actions]
  App --> Auth[Auth.js and mobile bearer validation]
  App --> Services[Role and resource checks in commerce services]
  Auth --> DB[(PostgreSQL sessions and attempt counters)]
  Services --> DB
  Services --> Bucket[Private SeaweedFS or Supabase bucket]
  Razorpay[Razorpay test-mode webhook] --> Sig[Bounded raw body and signature verification]
  Sig --> Services
  Scheduler[Authorized scheduler] --> Services
  App --> Logs[Structured runtime logs]
  Services --> Audit[(Administrative audit records)]
```

Hosted environment variables configure the canonical origin, credentials and provider choices. Release verification uses independent staging resources. See [deployment](../PRODUCTION_DEPLOYMENT.md).
