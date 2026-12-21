# Production integration audit

| Integration           | Repository baseline                                              | Local path                     | Hosted gap                                                   | Status                            |
| --------------------- | ---------------------------------------------------------------- | ------------------------------ | ------------------------------------------------------------ | --------------------------------- |
| PostgreSQL            | Prisma 6 and versioned PostGIS/RLS migrations                    | Compose PostGIS                | Validate direct and pooled connections and hosted extensions | BLOCKED_BY_EXTERNAL_CONFIGURATION |
| Storage               | SeaweedFS and Supabase object adapters, private media proxies    | SeaweedFS                      | Verify bucket policy, object migration and media permissions | PARTIALLY_IMPLEMENTED             |
| Payment               | Razorpay test keys, signed callbacks and durable webhook journal | Checkout simulator             | Verify provider access, live-key policy and recovery         | PARTIALLY_IMPLEMENTED             |
| Refunds               | Provider receipt lookup and locked ledger effects                | Simulator                      | Verify provider status and ambiguous timeout handling        | PARTIALLY_IMPLEMENTED             |
| Email and auth        | SMTP login OTP, Auth.js and revocable mobile sessions            | Mailpit                        | Provider selection, recovery and durable transactional email | PARTIALLY_IMPLEMENTED             |
| Delivery verification | Scoped, expiring, hashed codes                                   | On-screen development codes    | Approved private delivery channel                            | LOCAL_ONLY                        |
| Settlements           | Balanced ledger, payable holds and simulator                     | Simulated settlement           | Approved seller and courier disbursement arrangement         | BLOCKED_BY_EXTERNAL_CONFIGURATION |
| Jobs                  | Authenticated endpoints and PostgreSQL job leases                | CLI and server actions         | Scheduler configuration and additional job coverage          | PARTIALLY_IMPLEMENTED             |
| Maps and tracking     | Leaflet and privacy-scoped PostgreSQL polling                    | Browser and mobile geolocation | Approved hosted tiles and attribution                        | BLOCKED_BY_EXTERNAL_CONFIGURATION |
| Rate limits           | PostgreSQL-backed authentication and operation counters          | PostgreSQL                     | Load and abuse verification on actual infrastructure         | PRODUCTION_IMPLEMENTED            |
| Monitoring            | Health, readiness and job journal                                | Console and local health       | Production observability verification                        | PARTIALLY_IMPLEMENTED             |

Configuration details and test evidence are maintained in the Phase 7 environment, testing and deployment documents. External verification requires test credentials and authorized infrastructure.

## Phase 7 implementation update

- **Database and bootstrap** use the existing Prisma client and migration history. Hosted pooling and PostGIS permissions still need actual infrastructure verification. Bootstrap creates an administrator and requires an initialized ledger.
- **Payment and refunds** use Razorpay test credentials, verified signed events, persisted receipt recovery, a bounded reconciliation job and a persistent refund idempotency key. Live credentials are blocked by repository policy. External merchant verification remains pending.
- **Storage** has a private Supabase adapter, authenticated downloads, profile photo handling, authorized artwork signing, safe approved copies and retry of recorded deletions. Hosted bucket credentials and policy verification are pending.
- **Email and authentication** have SMTP and Resend, encrypted single-use account links, an outbox, delivery verification by email in hosted environments and password-change session revocation. A provider-accepted message and a delivered inbox message are separate verification levels.
- **Settlements** remain blocked by the unresolved approvals in [settlement setup](SETTLEMENT_PROVIDER_SETUP.md). The local simulator and existing financial history are available.
- **Scheduler, tracking and monitoring** use authenticated job endpoints, SQL-backed job coordination, configurable public map settings and redacted structured logs with request IDs. Managed error monitoring and continuous background tracking are outside the implemented scope. Hosted cron, map usage and operational alerts need owner approval and controlled verification.
