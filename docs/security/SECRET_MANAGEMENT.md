# Secret management

Use local environment files for development and scoped host secrets for staging and production. Keep database, scheduler, Auth.js, Razorpay, mail and Supabase service role credentials server-only. The Expo build should receive public connection configuration only. Keep local demo credentials ignored.

CI runs a tracked-file check for common credential signatures and unexpected environment files. A repository history review, secret inventory, and live rotation verification require the actual repository and approved environment access. See [environment variables](../ENVIRONMENT_VARIABLES.md).
