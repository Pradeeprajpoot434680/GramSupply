# Authentication and authorization

The stable Auth.js v4 Credentials provider verifies normalized email and password. Passwords use salted scrypt with timing-safe verification. An encrypted JWT session uses Auth.js cookie protections, including HTTP-only and secure cookies on HTTPS. Session lifetime is configured to eight hours. Sign-out clears the session cookie. Dashboard and mutation authorization re-read the actor’s current database role and account status.

Public registration accepts shopkeepers, wholesalers and delivery partners. Shopkeepers start active. Wholesalers and delivery partners can onboard while pending. Only active, verified delivery partners with completed onboarding can go online. Administrators are created with the explicit seed procedure.

The proxy checks for a valid session on dashboard routes. Server page loaders and mutation actions enforce the actual access rules. Auth.js protects its own mutation handlers. Next.js Server Actions perform origin checks on custom mutations. The private REST endpoint is read-only and uses the same server authorization helper.

Authentication counters are persisted and updated atomically in PostgreSQL. Limits apply over 15 minutes to the login account, the request source, and the registration source. The Vercel-specific forwarding header supplies the source when available. Other environments use a shared source bucket. Login errors are deliberately generic. Registration reports duplicates without returning database detail.

A delivery licence is optional and encrypted with AES-256-GCM. The form accepts replacement and deletion. Profile responses exclude its stored value. Production key rotation needs a migration plan before changing the secret if licence values must be retained.

Admin verification of wholesaler accounts and stores is available in Phase 2. Email verification, password reset and delivery partner approval workflows remain pending.
