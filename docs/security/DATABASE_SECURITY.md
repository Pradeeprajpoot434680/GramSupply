# Database security

The additive migration creates `WebSession` with default-deny RLS, explicit revocation of public and optional Supabase browser role grants, an expiry index and cascading user ownership. Prisma server code validates the session plus account status. Existing PostGIS, reservations, money and immutable history remain in the existing migration sequence.

Use separate runtime and migration credentials with the approved grants, and verify Supabase browser roles and Data API exposure on staging. See [database connection and TLS setup](../DATABASE.md).
