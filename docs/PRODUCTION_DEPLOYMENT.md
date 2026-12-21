# Production deployment

1. Obtain owner approval for staging infrastructure, provider account access, budget and the release plan.
2. Create separate Supabase projects. Enable PostGIS as required by the project and create the private bucket. Set pooled runtime and direct or session-pooler migration URLs using the [Supabase setup](SUPABASE_SETUP.md).
3. Create Razorpay Test Mode credentials and a dedicated webhook secret. Configure an approved SMTP or Resend sender. Select a scheduler and approved map tile configuration.
4. Load the matching environment template into the hosting environment and set the real deployment origin. Run `pnpm env:check` before starting the application.
5. Apply migrations once from a controlled runner with `pnpm db:migrate:deploy`. Run `pnpm db:bootstrap:production` with securely injected administrator name, email and password. Remove the bootstrap password afterwards. Database migrations initialize the ledger. Configure approved categories through admin.
6. Run `pnpm lint`, `pnpm typecheck`, `pnpm test` and `pnpm build`. Deploy only after approval. Do not run migrations per serverless instance.
7. Register the payment webhook, OAuth callback if used, and scheduler. Run `pnpm integrations:check`, then approved staging tests. Check job logs, error output, private media, account suspension and storage backup procedures.
8. Obtain a separate financial approval. This release is restricted to Razorpay test keys, and real payouts remain blocked pending the selected fund-flow and provider approval.

See [Vercel project setup](VERCEL_DEPLOYMENT.md), [environment variables](ENVIRONMENT_VARIABLES.md) and [production testing](PRODUCTION_TESTING.md). No external account was provisioned and this work does not deploy the application.
