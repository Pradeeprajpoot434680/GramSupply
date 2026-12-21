import Link from "next/link";
import { notFound } from "next/navigation";
import {
  SupportCategory,
  SupportPriority,
  SupportStatus,
} from "@prisma/client";
import { dashboardUser } from "@/lib/authorization";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { idSchema, queryValue, type Query } from "@/lib/trade";
import type { Role } from "@/modules/auth/roles";
import { getTicket, listTickets } from "@/modules/support/service";
import { SupportForm } from "./form";
const label = (value: string) =>
  value
    .toLowerCase()
    .replaceAll("_", " ")
    .replace(/^./, (char) => char.toUpperCase());
const input = "min-w-0 max-w-full rounded border px-3 py-2";
const paths: Record<Role, string> = {
  SHOPKEEPER: "/shopkeeper/support",
  WHOLESALER: "/wholesaler/support",
  DELIVERY_PERSON: "/delivery/support",
  ADMIN: "/admin/support",
};
const when = (date: Date) =>
  date.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  });
function Select({
  name,
  title,
  values,
  value,
  all = false,
}: {
  name: string;
  title: string;
  values: string[];
  value?: string;
  all?: boolean;
}) {
  return (
    <label className="grid min-w-0 grid-cols-1 gap-1">
      {title}
      <select name={name} className={input} defaultValue={value}>
        {all && <option value="">All</option>}
        {values.map((value) => (
          <option key={value} value={value}>
            {label(value)}
          </option>
        ))}
      </select>
    </label>
  );
}
export async function SupportList({
  role,
  searchParams,
}: {
  role: Role;
  searchParams: Promise<Query>;
}) {
  const actor = await dashboardUser(role);
  const search = await searchParams;
  const root = paths[role];
  const { rows, total, page, pageSize } = await listTickets(actor, search);
  const q = queryValue(search, "q"),
    status = queryValue(search, "status"),
    priority = queryValue(search, "priority");
  const link = (next: number) =>
    `${root}?${new URLSearchParams({ q, status, priority, page: String(next), pageSize: String(pageSize) })}`;
  const orders =
    role === "ADMIN"
      ? []
      : await db.order.findMany({
          where:
            role === "SHOPKEEPER"
              ? { shopkeeperId: actor.id }
              : role === "WHOLESALER"
                ? { store: { ownerId: actor.id } }
                : {
                    deliveryByOrder: {
                      some: { currentDeliveryPartnerId: actor.id },
                    },
                  },
          select: { id: true, orderNumber: true },
          take: 30,
          orderBy: { createdAt: "desc" },
        });
  return (
    <main className="wrap space-y-5 py-8">
      <h1 className="text-3xl font-bold">
        {role === "ADMIN" ? "Support inbox" : "How can we help?"}
      </h1>
      {role !== "ADMIN" && (
        <section className="panel space-y-3">
          <h2 className="font-semibold">Create a ticket</h2>
          <SupportForm action="create" root={root} label="Create ticket">
            <Select
              name="category"
              title="Category"
              values={Object.values(SupportCategory)}
              value="ORDER"
            />
            <label className="grid min-w-0 grid-cols-1 gap-1">
              Related order
              <select
                name="orderId"
                className={input}
                defaultValue={queryValue(search, "order")}
              >
                <option value="">None</option>
                {orders.map((order) => (
                  <option key={order.id} value={order.id}>
                    {order.orderNumber}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid min-w-0 grid-cols-1 gap-1">
              Subject
              <input
                name="subject"
                className={input}
                minLength={5}
                maxLength={140}
                required
              />
            </label>
            <label className="grid min-w-0 grid-cols-1 gap-1">
              Description
              <textarea
                name="description"
                className={input}
                minLength={10}
                maxLength={4000}
                required
                rows={4}
              />
            </label>
          </SupportForm>
        </section>
      )}
      <h2 className="text-xl font-semibold">
        {role === "ADMIN" ? "Tickets" : "Your tickets"}
      </h2>
      <form method="get" className="panel flex flex-wrap items-end gap-3">
        <label className="grid min-w-0 grid-cols-1 gap-1">
          Subject or ticket number
          <input className={input} name="q" defaultValue={q} />
        </label>
        <Select
          name="status"
          title="Status"
          values={Object.values(SupportStatus)}
          value={status}
          all
        />
        {role === "ADMIN" && (
          <Select
            name="priority"
            title="Priority"
            values={Object.values(SupportPriority)}
            value={priority}
            all
          />
        )}
        <button className="button button-outline">Filter</button>
      </form>
      {!rows.length && <p className="panel">No tickets match these filters.</p>}
      {rows.map((row) => (
        <article key={row.id} className="panel space-y-1">
          <Link href={`${root}/${row.id}`} className="font-semibold underline">
            {row.subject}
          </Link>
          <p className="break-all text-sm">
            {row.ticketNumber} · {label(row.status)} · {label(row.priority)}
          </p>
        </article>
      ))}
      <nav className="flex gap-3" aria-label="Ticket pages">
        {page > 1 && <Link href={link(page - 1)}>Previous</Link>}
        {page * pageSize < total && <Link href={link(page + 1)}>Next</Link>}
      </nav>
    </main>
  );
}
export async function SupportDetail({ role, id }: { role: Role; id: string }) {
  const actor = await dashboardUser(role);
  if (!idSchema.safeParse(id).success) notFound();
  const ticket = await getTicket(actor, id).catch((error) => {
    if (error instanceof AppError && error.code === "NOT_FOUND") notFound();
    throw error;
  });
  const root = paths[role];
  const admins =
    role === "ADMIN"
      ? await db.user.findMany({
          where: { role: "ADMIN", status: "ACTIVE" },
          select: { id: true, name: true },
          orderBy: { name: "asc" },
          take: 100,
        })
      : [];
  return (
    <main className="wrap space-y-5 py-8">
      <Link href={root} className="underline">
        All support tickets
      </Link>
      <section className="panel space-y-3">
        <h1 className="break-words text-3xl font-bold">{ticket.subject}</h1>
        <p className="break-all">
          {ticket.ticketNumber} · {label(ticket.status)} ·{" "}
          {label(ticket.priority)}
        </p>
        <p className="whitespace-pre-wrap break-words">{ticket.description}</p>
      </section>
      {role === "ADMIN" && ticket.status !== "CLOSED" && (
        <section className="panel space-y-3">
          <h2 className="font-semibold">Ticket administration</h2>
          <SupportForm id={id} action="manage" root={root} label="Save ticket">
            <Select
              name="status"
              title="Status"
              values={Object.values(SupportStatus)}
              value={ticket.status}
            />
            <Select
              name="priority"
              title="Priority"
              values={Object.values(SupportPriority)}
              value={ticket.priority}
            />
            <label className="grid min-w-0 grid-cols-1 gap-1">
              Assigned administrator
              <select
                name="assignedAdminId"
                className={input}
                defaultValue={ticket.assignedAdminId ?? ""}
              >
                <option value="">Unassigned</option>
                {admins.map((admin) => (
                  <option key={admin.id} value={admin.id}>
                    {admin.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid min-w-0 grid-cols-1 gap-1">
              Audit or resolution note
              <input
                name="reason"
                className={input}
                minLength={3}
                maxLength={500}
                required
              />
            </label>
          </SupportForm>
        </section>
      )}
      <section className="panel space-y-3">
        <h2 className="font-semibold">Conversation</h2>
        {ticket.messages.toReversed().map((message) => (
          <article className="rounded border p-3" key={message.id}>
            <p className="text-sm font-semibold">
              {message.sender.name} · {when(message.createdAt)}
              {message.internal ? " · Private admin note" : ""}
            </p>
            <p className="whitespace-pre-wrap break-words">{message.message}</p>
            {message.attachmentReference && (
              <a
                href={`/api/support-attachments/${message.id}`}
                className="underline"
              >
                View private attachment
              </a>
            )}
          </article>
        ))}
        {ticket.status !== "CLOSED" && (
          <SupportForm id={id} action="reply" root={root} label="Send reply">
            <label className="grid min-w-0 grid-cols-1 gap-1">
              Message
              <textarea
                className={input}
                name="message"
                required
                maxLength={4000}
                rows={4}
              />
            </label>
            <label className="grid min-w-0 grid-cols-1 gap-1">
              Optional image
              <input
                type="file"
                name="file"
                accept="image/jpeg,image/png,image/webp"
              />
            </label>
            {role === "ADMIN" && (
              <label>
                <input type="checkbox" name="internal" /> Private admin note
              </label>
            )}
          </SupportForm>
        )}
      </section>
      <section className="panel space-y-2">
        <h2 className="font-semibold">Status history</h2>
        {ticket.history.map((event) => (
          <p key={event.id}>
            {label(event.newStatus)} · {when(event.createdAt)}
            {event.reason && ` · ${event.reason}`}
          </p>
        ))}
      </section>
    </main>
  );
}
