import Link from "next/link";
import { dashboardUser } from "@/lib/authorization";
import { db } from "@/lib/db";
export default async function Page() {
  await dashboardUser("ADMIN");
  const cards = [
    [
      "Active accounts",
      "/admin/users?status=ACTIVE",
      db.user.count({ where: { status: "ACTIVE" } }),
    ],
    [
      "Stores awaiting review",
      "/admin/stores",
      db.store.count({ where: { verificationStatus: "PENDING" } }),
    ],
    [
      "Courier verification",
      "/admin/delivery-partners",
      db.deliveryPersonProfile.count({
        where: { verificationStatus: "UNDER_REVIEW" },
      }),
    ],
    [
      "Placed orders",
      "/admin/orders?status=PLACED",
      db.order.count({ where: { status: "PLACED" } }),
    ],
    [
      "Unassigned shipments",
      "/admin/deliveries/unassigned",
      db.delivery.count({ where: { status: "PENDING_ASSIGNMENT" } }),
    ],
    [
      "Open support tickets",
      "/admin/support?status=OPEN",
      db.supportTicket.count({ where: { status: "OPEN" } }),
    ],
    [
      "Refunds requiring attention",
      "/admin/refunds",
      db.refund.count({ where: { status: { in: ["REQUESTED", "FAILED"] } } }),
    ],
    [
      "Failed job runs",
      "/admin/system-health/jobs",
      db.jobExecution.count({ where: { status: "FAILED" } }),
    ],
  ] as const;
  const counts = await Promise.all(cards.map((card) => card[2]));
  return (
    <main className="wrap space-y-5 py-8">
      <h1 className="text-3xl font-bold">Administrator dashboard</h1>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {cards.map(([title, path], index) => (
          <Link key={title} href={path} className="panel block">
            <h2 className="text-sm font-semibold">{title}</h2>
            <p className="text-2xl font-bold">{counts[index]}</p>
          </Link>
        ))}
      </div>
      <nav aria-label="Administration tools" className="flex flex-wrap gap-3">
        {[
          ["Platform finance", "/admin/finance"],
          ["Audit logs", "/admin/audit-logs"],
          ["System health", "/admin/system-health"],
          ["Delivery pricing", "/admin/delivery-costs"],
        ].map(([title, path]) => (
          <Link className="button button-outline" key={path} href={path}>
            {title}
          </Link>
        ))}
      </nav>
    </main>
  );
}
