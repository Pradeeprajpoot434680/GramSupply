# Staging deployment

The staging verification workflow is gated by STAGING_VERIFICATION_ENABLED and main. Configure the staging environment with required reviewers and the staging origin and host variables. Launch only an approved staging deployment, migrate through the release procedure, then run the read-only probe and verify provider and telemetry behavior.
