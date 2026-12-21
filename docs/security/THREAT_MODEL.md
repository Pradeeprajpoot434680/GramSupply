# Threat model

Protected assets include credentials, session tokens, buyer addresses, courier documents and location, the inventory journal, order snapshots, and financial records. Trust boundaries sit at the browser and native API entry points, protected service calls, PostgreSQL and private object storage, and signed provider or scheduler callbacks.

| Threat | Control | Remaining exposure |
|---|---|---|
| Credential stuffing and OTP guessing | Per-source and per-account login limits, bounded OTP attempts, expiry and one-time use | Hosted edge controls and administrator enrolled factor |
| Session theft | Auth.js cookies, server-side absolute expiry, logout and recovery revocation, Expo SecureStore for native bearer | Session access continues until expiry or revocation |
| Cross-account access | Server actor, role, ownership and scoped queries | Enumerated route-by-route staging review |
| Browser request forgery | Origin and Fetch Metadata, Auth.js CSRF controls, Next server-action protections | Validate canonical origin behind the hosted edge |
| Provider impersonation or duplicate callbacks | Raw-body signature verification, authoritative totals, unique references and transaction locks | Hosted Razorpay test-mode webhook evidence |
| Private media disclosure | Application ownership checks, private bucket and authenticated proxy | Hosted bucket and grant validation |
| Expensive requests | Byte bounds, pagination, shared limits and job locks | Edge rate limits and alerting |
