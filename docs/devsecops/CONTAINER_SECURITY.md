# Container security

Run `pnpm security:containers` with an approved Trivy installation. The command enumerates the application and monitoring Compose images and writes sanitized vulnerability reports into the ignored artifacts directory. Validate and pin image digests before relying on a hosted or shared deployment.
