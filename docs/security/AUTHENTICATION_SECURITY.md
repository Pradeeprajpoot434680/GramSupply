# Authentication security

See [Authentication](../AUTHENTICATION.md) for registration, OAuth and mail flows. Passwords use salted scrypt with constant-time comparison. Web credentials sign-in and native credentials sign-in require an expiring email challenge. Web Google sign-in requires a matching account and verified Google email, then uses the application email challenge.

Web JWTs must reference a live PostgreSQL session row for the same user. Each row has an eight-hour absolute lifetime. Logout revokes the current row, reset revokes all web and mobile rows in the password-change transaction, and the retention job removes expired rows. Apply the new migration before starting the updated app. Existing browser users must sign in again. Auth.js clears the local cookie even if the database is unavailable during logout. Check the sign-out error log and revoke the row when service returns if revocation failed. Native bearer tokens are stored as hashes with an eight-hour expiry.

The existing email challenge applies to administrators. Independent administrator factor enrollment, confirmation, one-time recovery codes, reset and step-up remain a release blocker.
