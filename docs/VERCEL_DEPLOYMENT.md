# Vercel deployment

After approval, connect the project to Vercel using the Next.js preset and the project's Node 22 and pnpm versions. Configure isolated Preview and Production environments. Apply database migrations from an approved release step over DIRECT_URL and deploy the corresponding application version. Use application protection for staging, verify readiness and role logins, then check storage, test payment reconciliation and scheduler access before any public release.

The checked-in scheduled routes accept authenticated GET and POST requests. Configure a scoped CRON_SECRET and verify the plan cadence and scheduler authentication in the approved hosted environment. [Vercel Cron instructions](https://vercel.com/docs/cron-jobs)
