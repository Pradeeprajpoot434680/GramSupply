import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { dashboardUser, requireRole } from "@/lib/authorization";
import { db } from "@/lib/db";
import { idSchema } from "@/lib/trade";
import { safeError } from "@/lib/errors";
import { changeAccountStatus } from "@/modules/admin/users";
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ userId: string }>;
  searchParams: Promise<{ result?: string }>;
}) {
  await dashboardUser("ADMIN");
  const { userId } = await params;
  if (!idSchema.safeParse(userId).success) notFound();
  const [user, activity] = await Promise.all([
    db.user.findUnique({
      where: { id: userId },
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        status: true,
        createdAt: true,
        stores: { select: { id: true, name: true }, take: 20 },
        orderByShopkeeper: {
          select: { id: true, orderNumber: true, status: true },
          take: 15,
          orderBy: { createdAt: "desc" },
        },
        orderByWholesaler: {
          select: { id: true, orderNumber: true, status: true },
          take: 15,
          orderBy: { createdAt: "desc" },
        },
        supportTickets: {
          select: { id: true, subject: true, status: true },
          take: 15,
          orderBy: { updatedAt: "desc" },
        },
      },
    }),
    db.auditLog.findMany({
      where: { entityType: "User", entityId: userId },
      select: { id: true, action: true, createdAt: true },
      take: 20,
      orderBy: { createdAt: "desc" },
    }),
  ]);
  if (!user) notFound();
  async function submit(form: FormData) {
    "use server";
    let result = "saved";
    try {
      await changeAccountStatus(await requireRole("ADMIN"), userId, {
        status: form.get("status"),
        reason: form.get("reason"),
      });
    } catch (error) {
      result = safeError(error).code;
    }
    redirect(`/admin/users/${userId}?result=${encodeURIComponent(result)}`);
  }
  const { result } = await searchParams;
  return (
    <main className="wrap space-y-4 py-8">
      <Link className="underline" href="/admin/users">
        All users
      </Link>
      <section className="panel space-y-2">
        <h1 className="text-3xl font-bold">{user.name}</h1>
        <p>
          {user.email} · {user.role} · {user.status}
        </p>
        <p>
          Registered{" "}
          {user.createdAt.toLocaleDateString("en-IN", {
            timeZone: "Asia/Kolkata",
          })}
        </p>
        {user.role === "DELIVERY_PERSON" && (
          <Link
            className="underline"
            href={`/admin/delivery-partners/${userId}`}
          >
            View courier profile
          </Link>
        )}
      </section>
      {user.role !== "ADMIN" && (
        <section className="panel space-y-2">
          <h2 className="font-semibold">Account status</h2>
          <form action={submit} className="grid max-w-xl gap-2">
            <label className="grid gap-1">
              Action
              <select name="status" className="rounded border p-2">
                <option value="SUSPENDED">Suspend</option>
                <option value="INACTIVE">Deactivate</option>
                <option value="ACTIVE">Reactivate</option>
              </select>
            </label>
            <label className="grid gap-1">
              Reason
              <input
                name="reason"
                minLength={5}
                maxLength={500}
                required
                className="rounded border p-2"
              />
            </label>
            <button className="button button-outline">Update status</button>
          </form>
          {result && (
            <p role="status">
              {result === "saved"
                ? "Account status saved."
                : "The status change was declined. Check eligibility and active work."}
            </p>
          )}
        </section>
      )}
      <section className="panel space-y-2">
        <h2 className="font-semibold">Related records</h2>
        {user.stores.map((store) => (
          <p key={store.id}>
            <Link className="underline" href={`/admin/stores/${store.id}`}>
              {store.name}
            </Link>
          </p>
        ))}
        {[...user.orderByShopkeeper, ...user.orderByWholesaler].map((order) => (
          <p key={order.id} className="break-all">
            <Link className="underline" href={`/admin/orders/${order.id}`}>
              {order.orderNumber}
            </Link>{" "}
            · {order.status}
          </p>
        ))}
        {user.supportTickets.map((ticket) => (
          <p key={ticket.id}>
            <Link className="underline" href={`/admin/support/${ticket.id}`}>
              {ticket.subject}
            </Link>{" "}
            · {ticket.status}
          </p>
        ))}
      </section>
      <section className="panel space-y-2">
        <h2 className="font-semibold">Administrative activity</h2>
        {!activity.length && <p>No account actions recorded.</p>}
        {activity.map((event) => (
          <p key={event.id}>
            {event.action} ·{" "}
            {event.createdAt.toLocaleDateString("en-IN", {
              timeZone: "Asia/Kolkata",
            })}
          </p>
        ))}
      </section>
    </main>
  );
}
