# API security matrix

| Route family | Security boundary |
|---|---|
| Auth.js and mobile auth | Auth.js CSRF and validated OTP flow, or bounded native JSON and expiring bearer issuance |
| Checkout, order and payment commands | Role and ownership, origin validation and schemas for JSON commands |
| Mobile commerce | Shared bearer/session resolver, role-specific service checks, bounded JSON and operation limits |
| Razorpay callback | 256,000-byte cap, raw-byte signature, idempotent reconciliation |
| Job APIs | Scheduler bearer validation |
| Authorized private files | Scoped service lookup before object read and private cache controls |
| Health and readiness | Public status only |

The shared JSON boundary accepts `application/json` with optional parameters and allows up to 64 KiB. Oversize and incompatible media responses use HTTP 413 and 415. Auth.js handles its own protocol and Next.js separately limits server actions to 3 MB. See the [route catalog](../API.md).
