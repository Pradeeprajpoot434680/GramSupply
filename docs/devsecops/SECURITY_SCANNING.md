# Security scanning

The manually runnable passive workflow invokes the normal CI job with an isolated build. Its probe checks anonymous access, security headers, disabled local metrics and cross-origin response behavior. It sends fixed GET requests. Intrusive DAST and hosted scanning were outside this phase verification.
