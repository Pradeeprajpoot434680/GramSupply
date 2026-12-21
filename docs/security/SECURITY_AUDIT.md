# Phase 8 security audit

The review focused on authentication and session handling, representative web and mobile API boundaries, shared throttling, payment and storage service boundaries, database migrations, and dependency and secret checks. The release remains gated by administrator factor enrollment and recovery, the mobile toolchain advisories, and hosted verification.

| ID | Severity | Finding | Disposition |
|---|---|---|---|
| GS-01 | High | Browser logout cleared its cookie while a copy of the JWT could retain server access. | The server now requires an unexpired private session record. Logout and password reset revoke records. |
| GS-02 | Medium | Shared JSON parsing had no byte ceiling and the Razorpay handler applied its ceiling after buffering. | A bounded reader checks advertised length and actual bytes. |
| GS-03 | Medium | Shared origin checks admitted an alternate request URL origin and omitted Fetch Metadata checks. | Cookie-capable API mutation guards enforce the canonical browser origin and reject cross-site Fetch Metadata. |
| GS-04 | Low | Shared API throttles omitted retry timing and structured denial events. | Auth and operation throttles return remaining window time. Wrapped APIs set `Retry-After` and emit restricted warning fields. |
| GS-05 | Low | HSTS selection was specific to Vercel production. | Hosted staging and production builds with an HTTPS canonical URL emit HSTS. |
| GS-06 | Low | The tracked-file secret guard rejected the checked-in environment templates. | Explicit template names pass filename checks and remain subject to content checks. |
| GS-07 | High | Administrator sign-in uses email codes and lacks separately enrolled factor recovery and reset. | Open. Required for the production security gate. |
| GS-08 | Medium | CSP enforces baseline directives. A nonce-based script policy and reporting are pending. | Open. Validate checkout, map and OAuth compatibility in staging. |

These are eight application or operational findings, including two high and zero critical. Registry advisories are counted separately in the [verification record](SECURITY_TESTING.md). See the [readiness matrix](SECURITY_READINESS.md) for unverified controls.
