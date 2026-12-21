import { commitStorageUpload } from "@/modules/storage/intents";
import { randomUUID } from "node:crypto";
import {
  SupportCategory,
  SupportPriority,
  SupportStatus,
  type Prisma,
} from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import {
  conflict,
  idSchema,
  missing,
  pageQuery,
  type Query,
} from "@/lib/trade";
import { rateLimit } from "@/lib/rate-limit";
import { audit } from "@/modules/audit/service";
import { notify } from "@/modules/notifications/service";
import { assertRole } from "@/modules/users/policy";
import { withActor, type Actor } from "@/modules/users/repository";

const text = (min: number, max: number) => z.string().trim().min(min).max(max);
const ticketInput = z
  .object({
    category: z.enum(SupportCategory),
    subject: text(5, 140),
    description: text(10, 4000),
    orderId: idSchema.optional(),
    deliveryId: idSchema.optional(),
    paymentId: idSchema.optional(),
  })
  .strict();
const scope = (actor: Actor) =>
  actor.role === "ADMIN" ? {} : { createdById: actor.id };

export async function createTicket(actor: Actor, input: unknown) {
  assertRole(actor.role, ["SHOPKEEPER", "WHOLESALER", "DELIVERY_PERSON"]);
  const data = ticketInput.parse(input);
  await rateLimit("support.create", actor.id, 8, 3600);
  return withActor(actor, async (tx) => {
    const deliveries =
      actor.role === "DELIVERY_PERSON"
        ? { currentDeliveryPartnerId: actor.id }
        : actor.role === "WHOLESALER"
          ? { store: { ownerId: actor.id } }
          : { shopkeeperId: actor.id };
    const delivery = data.deliveryId
      ? await tx.delivery.findFirst({
          where: { id: data.deliveryId, ...deliveries },
          select: { orderId: true },
        })
      : null;
    if (data.deliveryId && !delivery) missing("Delivery");
    if (delivery && data.orderId && delivery.orderId !== data.orderId)
      conflict("Select records from the same order.");
    const orderId = data.orderId ?? delivery?.orderId;
    const orderFilter: Prisma.OrderWhereInput =
      actor.role === "SHOPKEEPER"
        ? { shopkeeperId: actor.id }
        : actor.role === "WHOLESALER"
          ? { store: { ownerId: actor.id } }
          : {
              deliveryByOrder: { some: { currentDeliveryPartnerId: actor.id } },
            };
    const order = orderId
      ? await tx.order.findFirst({
          where: { id: orderId, ...orderFilter },
          select: { checkoutId: true },
        })
      : null;
    if (orderId && !order) missing("Order");
    if (
      data.paymentId &&
      (actor.role !== "SHOPKEEPER" ||
        !(await tx.payment.findFirst({
          where: {
            id: data.paymentId,
            userId: actor.id,
            checkoutId: order?.checkoutId,
          },
          select: { id: true },
        })))
    )
      missing("Payment");
    return tx.supportTicket.create({
      data: {
        ...data,
        orderId,
        createdById: actor.id,
        ticketNumber: `GS-T-${randomUUID().replaceAll("-", "").toUpperCase()}`,
        history: { create: { changedById: actor.id, newStatus: "OPEN" } },
      },
    });
  });
}
export async function listTickets(actor: Actor, query: Query) {
  const { skip, pageSize, page, q } = pageQuery(query);
  const where: Prisma.SupportTicketWhereInput = {
    ...scope(actor),
    status: z.enum(SupportStatus).safeParse(query.status).data,
    priority: z.enum(SupportPriority).safeParse(query.priority).data,
    OR: q
      ? [
          { ticketNumber: { contains: q, mode: "insensitive" } },
          { subject: { contains: q, mode: "insensitive" } },
        ]
      : undefined,
  };
  const [rows, total] = await Promise.all([
    db.supportTicket.findMany({
      where,
      skip,
      take: pageSize,
      orderBy: [{ updatedAt: "desc" }, { id: "desc" }],
    }),
    db.supportTicket.count({ where }),
  ]);
  return { rows, total, pageSize, page };
}
export async function getTicket(actor: Actor, input: unknown) {
  return (
    (await db.supportTicket.findFirst({
      where: { id: idSchema.parse(input), ...scope(actor) },
      include: {
        messages: {
          where: actor.role === "ADMIN" ? {} : { internal: false },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take: 100,
          select: {
            id: true,
            message: true,
            internal: true,
            createdAt: true,
            sender: { select: { name: true } },
            attachmentReference: true,
          },
        },
        history: {
          orderBy: { createdAt: "desc" },
          take: 50,
          select: {
            id: true,
            previousStatus: true,
            newStatus: true,
            createdAt: true,
            reason: actor.role === "ADMIN",
          },
        },
      },
    })) ?? missing("Support ticket")
  );
}
async function ticketLocked(
  tx: Prisma.TransactionClient,
  actor: Actor,
  id: string,
) {
  const ticket =
    (await tx.supportTicket.findFirst({
      where: { id, ...scope(actor) },
      select: { id: true },
    })) ?? missing("Support ticket");
  await tx.$queryRaw`SELECT id FROM "SupportTicket" WHERE id=${ticket.id}::uuid FOR UPDATE`;
  return tx.supportTicket.findUniqueOrThrow({ where: { id } });
}
export async function replyTicket(
  actor: Actor,
  resourceId: unknown,
  input: unknown,
  attachmentReference?: string,
) {
  const id = idSchema.parse(resourceId);
  const { message, internal } = z
    .object({ message: text(1, 4000), internal: z.boolean().default(false) })
    .strict()
    .parse(input);
  if (internal) assertRole(actor.role, ["ADMIN"]);
  await rateLimit("support.reply", actor.id, 40, 600);
  return withActor(actor, async (tx) => {
    const ticket = await ticketLocked(tx, actor, id);
    if (ticket.status === "CLOSED") conflict("This ticket is closed.");
    await tx.supportMessage.create({
      data: {
        ticketId: id,
        senderId: actor.id,
        message,
        internal,
        attachmentReference,
      },
    });
    if (attachmentReference) await commitStorageUpload(tx, attachmentReference);
    const next =
      actor.role !== "ADMIN" && ticket.status === "WAITING_FOR_USER"
        ? "IN_PROGRESS"
        : ticket.status;
    await tx.supportTicket.update({
      where: { id },
      data: { status: next, updatedAt: new Date() },
    });
    if (next !== ticket.status)
      await tx.supportStatusHistory.create({
        data: {
          ticketId: id,
          changedById: actor.id,
          previousStatus: ticket.status,
          newStatus: next,
        },
      });
    const recipient =
      actor.role === "ADMIN" && !internal
        ? ticket.createdById
        : actor.role !== "ADMIN"
          ? ticket.assignedAdminId
          : null;
    if (recipient)
      await notify(
        tx,
        recipient,
        "SUPPORT_REPLY",
        "New support reply",
        ticket.ticketNumber,
        "SupportTicket",
        id,
      );
  });
}
const transitions: Record<SupportStatus, SupportStatus[]> = {
  OPEN: ["IN_PROGRESS", "WAITING_FOR_USER", "RESOLVED"],
  IN_PROGRESS: ["WAITING_FOR_USER", "RESOLVED"],
  WAITING_FOR_USER: ["IN_PROGRESS", "RESOLVED"],
  RESOLVED: ["IN_PROGRESS", "CLOSED"],
  CLOSED: [],
};
export function manageTicket(
  actor: Actor,
  resourceId: unknown,
  input: unknown,
) {
  assertRole(actor.role, ["ADMIN"]);
  const id = idSchema.parse(resourceId);
  const data = z
    .object({
      status: z.enum(SupportStatus),
      priority: z.enum(SupportPriority),
      assignedAdminId: idSchema.nullable(),
      reason: text(3, 500),
    })
    .strict()
    .parse(input);
  return withActor(actor, async (tx) => {
    const ticket = await ticketLocked(tx, actor, id);
    if (ticket.status === "CLOSED") conflict("This ticket is closed.");
    if (
      ticket.status !== data.status &&
      !transitions[ticket.status].includes(data.status)
    )
      conflict("This ticket cannot move to that status.");
    if (
      data.assignedAdminId &&
      !(await tx.user.findFirst({
        where: { id: data.assignedAdminId, role: "ADMIN", status: "ACTIVE" },
        select: { id: true },
      }))
    )
      missing("Administrator");
    const now = new Date();
    await tx.supportTicket.update({
      where: { id },
      data: {
        status: data.status,
        priority: data.priority,
        assignedAdminId: data.assignedAdminId,
        resolvedAt:
          data.status === "RESOLVED"
            ? (ticket.resolvedAt ?? now)
            : data.status === "IN_PROGRESS"
              ? null
              : undefined,
        closedAt: data.status === "CLOSED" ? now : undefined,
      },
    });
    if (ticket.status !== data.status) {
      await tx.supportStatusHistory.create({
        data: {
          ticketId: id,
          changedById: actor.id,
          previousStatus: ticket.status,
          newStatus: data.status,
          reason: data.reason,
        },
      });
      await notify(
        tx,
        ticket.createdById,
        "SUPPORT_STATUS",
        "Support ticket updated",
        ticket.ticketNumber,
        "SupportTicket",
        id,
      );
    }
    await audit(tx, actor.id, "SUPPORT_UPDATED", "SupportTicket", id, {
      status: data.status,
      priority: data.priority,
      assignedAdminId: data.assignedAdminId,
      reason: data.reason,
    });
  });
}
