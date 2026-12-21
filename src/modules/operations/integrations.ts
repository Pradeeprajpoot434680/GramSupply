import { verifyPrivateStorage } from "@/modules/storage/supabase";
import {
  isLocalApplication,
  paymentProvider,
  providerConfiguration,
  settlementSimulation,
} from "@/config/environment";
import { db } from "@/lib/db";
import { razorpay } from "@/modules/payments/razorpay-client";
import { uploadsEnabled } from "@/modules/storage/service";
import { readiness } from "./health";

type Status =
  | "NOT_CONFIGURED"
  | "CONFIGURED"
  | "CONNECTED"
  | "VERIFIED"
  | "DEGRADED"
  | "DISABLED"
  | "BLOCKED";
type Integration = {
  name: string;
  provider: string;
  status: Status;
  detail: string;
};

export async function integrationStatus(probe = false): Promise<Integration[]> {
  const config = providerConfiguration();
  const health = await readiness();
  const [job, mail] =
    health.database && health.migrations
      ? await Promise.all([
          db.jobExecution.findFirst({
            where: {
              jobName: {
                in: ["mail", "provider-reconciliation", "auth-retention"],
              },
            },
            orderBy: { startedAt: "desc" },
            select: { status: true, startedAt: true },
          }),
          db.emailOutbox.findFirst({
            where: { sentAt: { not: null } },
            select: { id: true },
          }),
        ])
      : [null, null];
  let storage: Status = uploadsEnabled() ? "CONFIGURED" : "NOT_CONFIGURED";
  let payment: Status =
    paymentProvider() === "disabled"
      ? "DISABLED"
      : paymentProvider() === "simulator"
        ? isLocalApplication()
          ? "CONFIGURED"
          : "DISABLED"
        : process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET
          ? "CONFIGURED"
          : "NOT_CONFIGURED";
  if (probe) {
    await Promise.all([
      (async () => {
        if (config.STORAGE_PROVIDER !== "supabase" || storage !== "CONFIGURED")
          return;
        try {
          storage = (await verifyPrivateStorage()) ? "CONNECTED" : "DEGRADED";
        } catch {
          storage = "DEGRADED";
        }
      })(),
      (async () => {
        if (paymentProvider() !== "razorpay" || payment !== "CONFIGURED")
          return;
        try {
          await razorpay(5000).orders.all({ count: 1 });
          payment = "CONNECTED";
        } catch {
          payment = "DEGRADED";
        }
      })(),
    ]);
  }
  return [
    {
      name: "Database",
      provider: "PostgreSQL / PostGIS",
      status: health.ready
        ? "CONNECTED"
        : health.database
          ? "DEGRADED"
          : "NOT_CONFIGURED",
      detail: health.migrations
        ? "PostGIS and migrations present."
        : "Verify PostGIS and applied migrations.",
    },
    {
      name: "Storage",
      provider: config.STORAGE_PROVIDER ?? "Not selected",
      status: storage,
      detail: "Supabase probe checks bucket accessibility and private policy.",
    },
    {
      name: "Payments",
      provider: paymentProvider(),
      status: payment,
      detail: "Read-only provider check. Razorpay test keys only.",
    },
    {
      name: "Email",
      provider: config.EMAIL_PROVIDER,
      status: mail ? "CONNECTED" : "CONFIGURED",
      detail: mail
        ? "Provider accepted a queued message. Inbox delivery must be verified separately."
        : "Send and observe an approved test email to verify delivery.",
    },
    {
      name: "Scheduler",
      provider: config.SCHEDULER_PROVIDER ?? "local",
      status:
        job?.status === "FAILED"
          ? "DEGRADED"
          : job
            ? "CONNECTED"
            : "CONFIGURED",
      detail: job
        ? `Last Phase 7 job started at ${job.startedAt.toISOString()}.`
        : "Phase 7 job history is empty.",
    },
    {
      name: "Settlements",
      provider: settlementSimulation() ? "simulator" : "disabled",
      status: settlementSimulation() ? "CONFIGURED" : "BLOCKED",
      detail:
        "Real payouts require an approved seller and courier disbursement arrangement.",
    },
  ];
}
