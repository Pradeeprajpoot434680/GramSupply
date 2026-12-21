# Security readiness

| Area | Previous status | Phase 8 change | Evidence | Final status |
|---|---|---|---|---|
| Authentication | Password, email OTP and reset | Rate limit retry metadata and protected session issuance | Password and recovery tests | IMPLEMENTED_AND_VERIFIED |
| Sessions | Expiring JWT and native bearer | Web registry, absolute expiry and logout/reset revocation | Database recovery and browser logout checks | IMPLEMENTED_AND_VERIFIED |
| Administrator MFA | Email challenge | Existing email challenge retained | Independent enrollment and recovery outstanding | KNOWN_LIMITATION |
| Authorization | Server role policies | Reviewed representative guards | Role-rejection integration tests | IMPLEMENTED_AND_VERIFIED |
| Resource ownership | Scoped service queries | Reviewed store, buyer, courier and ticket boundaries | Cross-user and cross-store integration tests | IMPLEMENTED_AND_VERIFIED |
| Input validation | Existing schemas | Bounded JSON and raw webhook bytes | Request validation tests | IMPLEMENTED_AND_VERIFIED |
| Rate limiting | Shared PostgreSQL counters | Retry timing, trusted-header validation and warnings | Concurrent counters and API response tests | IMPLEMENTED_AND_VERIFIED |
| Payment security | Authoritative totals and test gateway | Reviewed existing signature and refund boundaries | Local checkout and payment integration | PENDING_CONFIGURATION |
| Webhook security | Signature verification after raw read | Byte cap before verification | Bound and payment verification tests | PENDING_CONFIGURATION |
| Storage | Local and hosted adapters | Reviewed role-scoped files and private route responses | SeaweedFS storage suite | PENDING_CONFIGURATION |
| Database | SQL migrations and RLS | Private session table and readiness migration check | Isolated PostGIS migrations | PENDING_CONFIGURATION |
| Browser | Baseline CSP and Vercel HSTS | Canonical origins and hosted HTTPS HSTS | API boundary tests. Hosted headers pending. | IMPLEMENTED_BUT_UNVERIFIED |
| Secret management | CI tracked-file scan | Allow approved environment templates through filename check | Local source scan. Git history review pending. | IMPLEMENTED_BUT_UNVERIFIED |
| Security monitoring | Audit records and operational logs | Structured API and auth warnings | Local warning output. Hosted alert delivery pending. | PENDING_CONFIGURATION |
| Dependency security | Vulnerable development and Expo toolchain paths | Vitest update and scoped overrides | Both registry scans passed with zero advisories. Expo fingerprint and exports passed. | IMPLEMENTED_AND_VERIFIED |

| Gate | Result |
|---|---|
| LOCAL_SECURITY_VERIFIED | Passed for the implemented scope with isolated database, browser and mobile API checks |
| STAGING_SECURITY_VERIFIED | PENDING_CONFIGURATION |
| PRODUCTION_SECURITY_GATE_PASSED | PENDING_OWNER_APPROVAL and blocked by missing administrator factor enrollment, recovery and sensitive-operation step-up, hosted grant and provider checks, and tested monitoring |

Security approval and hosted configuration remain separate from a passing local suite. See the [audit](SECURITY_AUDIT.md), [test record](SECURITY_TESTING.md), and existing [owner decisions](../OWNER_DECISIONS.md).
