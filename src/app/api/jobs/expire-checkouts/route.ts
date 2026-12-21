import { privateRead } from "@/lib/private-api";
import { executeJob, requireJobSecret } from "@/modules/operations/jobs";
export function POST(request: Request) {
  return privateRead(async () => {
    requireJobSecret(request, process.env.CHECKOUT_JOB_SECRET);
    return executeJob("expire-checkouts");
  });
}
