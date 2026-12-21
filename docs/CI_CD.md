# Ci cd

GitHub Actions installs the frozen dependency graph, starts PostGIS and SeaweedFS, applies migrations to the isolated integration database and runs lint, strict types, tests, the production build and the Phase 6 support browser workflow. It also checks tracked files for selected secret signatures and audits production dependencies. The scanner emits file paths without matching values. Use repository-native secret scanning for broader history and push protection.

Hosted workflow execution and branch protection require repository access. Deployment and migration release tasks remain separately approved.
