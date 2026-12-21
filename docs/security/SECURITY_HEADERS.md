# Security headers

Next.js sets anti-framing, content-type, referrer and permissions controls and a baseline content security policy. Hosted HTTPS builds emit one year of HSTS. Confirm HTTPS redirects and final response headers at the deployed edge. Check checkout, OAuth, map tiles and Next hydration when extending CSP to a script allowlist.

JSON mutations use canonical origin and Fetch Metadata checks. Native HTTP and signed webhooks have protocol-specific authentication. Protected responses returned by the common API wrapper use `private, no-store` and vary by Cookie and Authorization.
