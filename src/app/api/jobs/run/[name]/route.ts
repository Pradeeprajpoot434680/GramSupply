import { privateRead } from "@/lib/private-api";
import { missing } from "@/lib/trade";
import { providerConfiguration } from "@/config/environment";
import {
  executeJob,
  jobNames,
  requireJobSecret,
  type JobName,
} from "@/modules/operations/jobs";

export const maxDuration = 120;

export function GET(
  request: Request,
  { params }: { params: Promise<{ name: string }> },
) {
  return privateRead(async () => {
    const config = providerConfiguration();
    if (
      config.SCHEDULER_PROVIDER !== "vercel" &&
      config.SCHEDULER_PROVIDER !== "external"
    )
      missing("Scheduled job");
    requireJobSecret(request, config.CRON_SECRET);
    const { name } = await params;
    if (!jobNames.includes(name as JobName)) return missing("Scheduled job");
    return executeJob(name as JobName);
  }, "scheduled_job");
}
export const POST = GET;
