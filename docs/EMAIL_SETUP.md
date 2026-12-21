# Email setup

For development select `EMAIL_PROVIDER=smtp`, set `SMTP_HOST=127.0.0.1`, `SMTP_PORT=1025` and `EMAIL_FROM=no-reply@gramsupply.test`. Start Mailpit with Compose. OTP emails are delivered immediately. Run `pnpm jobs:worker mail` to deliver queued verification, recovery and transactional emails.

For hosted SMTP use an approved authenticated sender with implicit TLS or STARTTLS. Set `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_SECURE` and `EMAIL_FROM`. For Resend, create a project API key with send permission, configure and verify the sender domain, set `EMAIL_PROVIDER=resend`, `RESEND_API_KEY` and `EMAIL_FROM`. Keep provider keys server-only. Delivery to a permitted test inbox is required to verify sender permissions, DNS and deliverability. [Resend API](https://resend.com/docs/api-reference/emails/send-email) · [Resend domains](https://resend.com/docs/dashboard/domains/introduction)

Keep the mail job running at a frequency that meets the verification and reset expiration windows. `ENABLE_EMAIL_NOTIFICATIONS` controls new commerce and welcome emails. Account verification and recovery remain available. SMTP acceptance confirms handoff to the provider. It does not establish inbox delivery. Use the provider dashboard to verify bounces and review current pricing and sending limits before approval.
