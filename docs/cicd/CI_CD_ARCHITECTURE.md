# CI and CD architecture

One reusable CI workflow serves pull requests, pushes and manually dispatched passive checks. Dedicated staging and production workflows rerun CI for the chosen revision and verify only an approved HTTPS endpoint. Deployment automation and environment credentials remain separately controlled.
