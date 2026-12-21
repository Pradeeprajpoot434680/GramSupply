# Environment Setup

Configure separate environment values from `.env.staging.example` and `.env.production.example` through the hosting dashboard. Run `pnpm env:check` followed by `pnpm integrations:check` only against an approved environment. Keep admin, metrics, job credentials and storage service keys server-side. [Environment reference](../ENVIRONMENT_VARIABLES.md)
