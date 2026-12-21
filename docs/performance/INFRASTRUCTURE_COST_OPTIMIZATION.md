# Infrastructure cost optimization

PostgreSQL stays authoritative. Redis remains optional and adds only a shared metadata cache. Record observed cache benefit before enabling a managed cache. Cost per fulfilled order equals recurring hosting, database, storage, egress, monitoring and allocated infrastructure costs divided by fulfilled order volume. Payment fees, payout policy and delivery cost belong in contribution margin modelling. No paid service or live provider was activated. [Infrastructure cost](../INFRASTRUCTURE_COST.md)

## Monthly model

Public list prices were checked on 8 December 2026. Estimates use USD before GST, assume one deploying Vercel seat, and exclude payment fees, domains, map service charges and optional off-platform exporters. Region, compute utilization and provider invoice currency require verification at procurement.

| Component | Local configuration | Hosted option | Driver and control |
|---|---|---|---|
| Application | Next.js on the development machine | Vercel Pro, $20 monthly platform fee | One deploying seat, included transfer and edge allocations, then usage credit and on-demand usage. Monitor function duration and egress. [Vercel Pro plan](https://vercel.com/docs/plans/pro-plan) |
| PostgreSQL | Local PostGIS container | Supabase Pro, from $25 monthly for one Micro project | Includes 8 GB disk and $10 compute credit. Added Micro project starts at $10. Track disk, connection waits and sustained CPU. [Supabase pricing](https://supabase.com/pricing) |
| Object storage | SeaweedFS | Supabase private Storage | Pro includes 100 GB file storage and 250 GB uncached egress. Track private image size and transfer. [Supabase pricing](https://supabase.com/pricing) |
| Redis | Optional loopback Redis | Optional HTTPS managed adapter | Budget $0 while disabled. Reassess only if representative measurements justify it. |
| Scheduler | Local worker | Existing authenticated Vercel or external scheduler | Included in the model's app usage allowance. Verify required frequency and invocation costs at release. |
| Background worker | Local polling script | Scheduled bounded handlers | Model assumes no separate hosted worker. Retries and backlog affect compute. |
| Monitoring | Local authenticated endpoint | Approved trace and metrics backend | Model excludes standalone hosted collector and alerting fees. Set explicit retention and sampling. |
| Email | Mailpit | Resend Free or transactional Pro | Free includes 3,000 per month and 100 per day. Pro is $20 for 50,000, with $0.90 per additional 1,000. [Resend pricing](https://resend.com/pricing) |

| Scenario | Monthly assumptions | Estimated base |
|---|---|---:|
| Pilot | One Micro project and 1,500 messages, at most 100 on any day | $45 |
| Growing | One Micro project and 20,000 messages | $65 |
| Higher usage | Production and staging on two Micro projects and 60,000 messages | $84 |

These are billing examples under the stated assumptions. All scenarios assume storage, egress and Vercel usage remain within their included allowances. The higher-usage example includes $9 transactional email overage and $10 for the second Micro project. Actual resource sizing and charges depend on hosted measurements and provider configuration.
