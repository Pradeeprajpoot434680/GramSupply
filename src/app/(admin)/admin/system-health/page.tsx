import Link from "next/link";
import { dashboardUser } from "@/lib/authorization";
import { readiness } from "@/modules/operations/health";
import { db } from "@/lib/db";
import app from "../../../../../package.json";
export default async function Page() {
  await dashboardUser("ADMIN");
  const [health, payments, refunds, failures] = await Promise.all([
    readiness(),
    db.paymentWebhookEvent.count({ where: { processingStatus: "FAILED" } }),
    db.refund.count({
      where: { status: { in: ["REQUESTED", "PROCESSING", "FAILED"] } },
    }),
    db.jobExecution.count({
      where: {
        status: "FAILED",
        startedAt: { gte: new Date(new Date().getTime() - 86400000) },
      },
    }),
  ]);
  return (
    <main className="wrap space-y-5 py-8">
      <h1 className="text-3xl font-bold">System health</h1>
      <section className="panel space-y-2">
        <p>Application version {app.version}</p>
        <p>Database {health.database ? "connected" : "unavailable"}</p>
        <p>
          Migrations {health.migrations ? "verified" : "pending verification"}
        </p>
        <p>
          Required configuration{" "}
          {health.configuration ? "present" : "incomplete"}
        </p>
        <p>
          Storage{" "}
          {health.storageConfigured ? "configured" : "configuration pending"}
        </p>
        <p>
          Payment mode{" "}
          {process.env.PAYMENT_PROVIDER === "razorpay"
            ? "Razorpay test"
            : process.env.NODE_ENV === "production"
              ? "Local simulator disabled"
              : "Local simulator"}
        </p>
        <p>
          {payments} failed webhook events · {refunds} refunds awaiting
          resolution · {failures} job failures in the past 24 hours
        </p>
        <Link
          className="underline block"
          href="/admin/system-health/integrations"
        >
          Integration status
        </Link>
        <Link className="underline" href="/admin/system-health/jobs">
          Scheduled job history
        </Link>
      </section>
    </main>
  );
}
