import { z } from "zod";
import { requireAuth } from "@/lib/authorization";
import { db } from "@/lib/db";
import { privateRead } from "@/lib/private-api";
import { jsonBody, sameOrigin } from "@/lib/checkout-api";
import { AppError } from "@/lib/errors";
import { idSchema, missing, pageQuery } from "@/lib/trade";
import { listAddresses } from "@/modules/addresses/repository";
import {
  addToCart,
  removeCartLines,
  updateCartLine,
} from "@/modules/cart/service";
import { razorpayCheckoutEnabled } from "@/config/environment";
import { codEnabled, simulatorEnabled } from "@/modules/checkout/service";
import { offerDelivery, respondToOffer } from "@/modules/deliveries/dispatch";
import {
  issueCode,
  listDeliveries,
  operateDelivery,
  recordLocation,
  scope,
  verifyCode,
} from "@/modules/deliveries/lifecycle";
import { changeStock } from "@/modules/inventory/service";
import {
  eligibleCancellation,
  getOrder,
  needsCancellationReview,
  orderList,
  reviewCancellation,
} from "@/modules/orders/service";
import { saveMarketplaceLocation } from "@/modules/marketplace/location";
import { assertRole } from "@/modules/users/policy";
import { updateAvailability } from "@/modules/users/service";
import { createListing } from "@/modules/store-products/service";
import {
  createTicket,
  getTicket,
  listTickets,
  manageTicket,
  replyTicket,
} from "@/modules/support/service";
import { remitCash } from "@/modules/finance/reporting";
import { setWishlist } from "@/modules/wishlist/service";

type Context = { params: Promise<{ parts: string[] }> };

async function mobileActor(request: Request) {
  if (!request.headers.has("authorization")) {
    throw new AppError("UNAUTHENTICATED", "Sign in to continue.");
  }
  return requireAuth();
}

export function GET(request: Request, { params }: Context) {
  return privateRead(async () => {
    const actor = await mobileActor(request);
    const [area, id, ...tail] = (await params).parts;
    if (tail.length) return missing("Endpoint");
    const query = Object.fromEntries(new URL(request.url).searchParams);
    const { pageSize, skip } = pageQuery(query);
    const page = <T>(items: T[]) => ({
      items: items.slice(0, pageSize),
      hasNext: items.length > pageSize,
    });
    if (area === "account" && !id) {
      return {
        user: actor,
        methods: {
          cash: codEnabled(),
          simulator: simulatorEnabled(),
          webOnline: razorpayCheckoutEnabled(),
        },
      };
    }
    if (area === "addresses" && !id) {
      assertRole(actor.role, ["SHOPKEEPER"]);
      return listAddresses(actor.id);
    }
    if (area === "orders" && !id) {
      assertRole(actor.role, ["SHOPKEEPER", "WHOLESALER", "ADMIN"]);
      return page(await orderList(actor, query, true));
    }
    if (area === "orders" && id) {
      assertRole(actor.role, ["SHOPKEEPER", "WHOLESALER", "ADMIN"]);
      const order = await getOrder(actor, id);
      return {
        id: order.id,
        orderNumber: order.orderNumber,
        status: order.status,
        totalAmount: order.totalAmount,
        paymentStatus: order.paymentStatus,
        sellerSnapshot: order.sellerSnapshot,
        checkout: order.checkout,
        deliveryByOrder: order.deliveryByOrder,
        orderItemByOrder: order.orderItemByOrder.map(
          ({ id, productName, quantity, totalAmount }) => ({
            id,
            productName,
            quantity,
            totalAmount,
          }),
        ),
        refunds: order.refundByOrder.map(({ id, amount, status }) => ({
          id,
          amount,
          status,
        })),
        cancellationReviewStatus: order.cancellationReviewStatus,
        canCancel: eligibleCancellation(actor.role, order.status),
        canRequestCancellation:
          needsCancellationReview(actor.role, order.status) &&
          order.cancellationReviewStatus === null,
        canReorder:
          actor.role === "SHOPKEEPER" && order.invoiceByOrder.length > 0,
      };
    }
    if (area === "pending-checkout" && !id) {
      assertRole(actor.role, ["SHOPKEEPER"]);
      return db.checkoutSession.findFirst({
        where: {
          userId: actor.id,
          status: { in: ["PENDING_PAYMENT", "PAYMENT_FAILED"] },
          expiresAt: { gt: new Date() },
        },
        orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        select: {
          id: true,
          checkoutNumber: true,
          status: true,
          paymentByCheckout: {
            select: { id: true, status: true, provider: true },
          },
        },
      });
    }
    if (area === "support") {
      if (!id) {
        const { rows, total } = await listTickets(actor, query);
        return { items: rows, hasNext: skip + rows.length < total };
      }
      const ticket = await getTicket(actor, id);
      return {
        id: ticket.id,
        subject: ticket.subject,
        ticketNumber: ticket.ticketNumber,
        category: ticket.category,
        description: ticket.description,
        status: ticket.status,
        priority: ticket.priority,
        assignedAdminId: actor.role === "ADMIN" ? ticket.assignedAdminId : null,
        messages: ticket.messages.map(
          ({ attachmentReference, ...message }) => ({
            ...message,
            hasAttachment: Boolean(attachmentReference),
          }),
        ),
      };
    }
    if (area === "cash" && !id) {
      assertRole(actor.role, ["ADMIN"]);
      return page(
        await db.cashCollection.findMany({
          orderBy: [{ collectedAt: "desc" }, { id: "desc" }],
          skip,
          take: pageSize + 1,
          select: {
            id: true,
            amount: true,
            remittedAt: true,
            delivery: { select: { deliveryNumber: true } },
            deliveryPartner: { select: { name: true } },
          },
        }),
      );
    }
    if (area === "offers" && !id) {
      assertRole(actor.role, ["DELIVERY_PERSON"]);
      return page(
        await db.deliveryAssignment.findMany({
          where: {
            deliveryPartnerId: actor.id,
            status: "OFFERED",
            expiresAt: { gt: new Date() },
          },
          select: {
            id: true,
            expiresAt: true,
            offeredPayout: true,
            delivery: {
              select: {
                deliveryNumber: true,
                store: { select: { name: true } },
              },
            },
          },
          orderBy: [{ expiresAt: "asc" }, { id: "asc" }],
          skip,
          take: pageSize + 1,
        }),
      );
    }
    if (area === "deliveries") {
      if (!id)
        return page(
          await listDeliveries(actor, undefined, { skip, take: pageSize + 1 }),
        );
      return (
        (await db.delivery.findFirst({
          where: { ...scope(actor), id: idSchema.parse(id) },
          select: {
            id: true,
            deliveryNumber: true,
            status: true,
            pickedUpAt: true,
            pickupAddressSnapshot: true,
            dropoffAddressSnapshot: true,
            store: { select: { name: true } },
            order: {
              select: {
                orderNumber: true,
                totalAmount: true,
                paymentStatus: true,
                checkout: { select: { paymentMethod: true } },
                orderItemByOrder: {
                  select: { id: true, productName: true, quantity: true },
                },
              },
            },
            cashCollectionByDelivery: {
              select: { amount: true, collectedAt: true, remittedAt: true },
            },
          },
        })) ?? missing("Delivery")
      );
    }
    return missing("Endpoint");
  });
}

export function POST(request: Request, { params }: Context) {
  return privateRead(async () => {
    sameOrigin(request);
    const actor = await mobileActor(request);
    const parts = await params;
    const [area, id, action, listingId, ...tail] = parts.parts;
    if (tail.length || (listingId && area !== "inventory"))
      return missing("Endpoint");
    const data = await jsonBody(request);
    if (area === "addresses" && !id)
      return saveMarketplaceLocation(actor, data);
    if (area === "cart") {
      if (!id) return addToCart(actor, data);
      if (action === "remove") {
        await removeCartLines(actor, { itemId: id });
        return { saved: true };
      }
      if (!action) return updateCartLine(actor, id, data);
    }
    if (area === "wishlist" && !id) {
      const { listingId, operation } = z
        .object({ listingId: idSchema, operation: z.enum(["save", "remove"]) })
        .strict()
        .parse(data);
      return setWishlist(actor, listingId, operation);
    }
    if (area === "support") {
      if (!id) return createTicket(actor, data);
      if (action === "reply") return replyTicket(actor, id, data);
      if (action === "manage") return manageTicket(actor, id, data);
    }
    if (area === "orders" && id && action === "cancellation-review")
      return reviewCancellation(actor, id, data);
    if (area === "cash" && id && action === "remit")
      return remitCash(actor, id);
    if (area === "inventory" && id && action === "listings" && !listingId)
      return createListing(actor, idSchema.parse(id), data);
    if (area === "inventory" && id && action === "restock" && listingId) {
      const values = z
        .object({ quantity: z.number().int().positive(), reason: z.string() })
        .strict()
        .parse(data);
      return changeStock(actor, idSchema.parse(id), idSchema.parse(listingId), {
        ...values,
        operation: "STOCK_IN",
      });
    }
    if (area === "availability" && !id) return updateAvailability(actor, data);
    if (area === "location" && !id) {
      const { deliveryId, ...point } = z
        .object({
          deliveryId: idSchema.optional(),
          latitude: z.number(),
          longitude: z.number(),
          accuracyMeters: z.number().optional(),
        })
        .strict()
        .parse(data);
      return recordLocation(actor, point, deliveryId);
    }
    if (area === "offers" && id && !action)
      return respondToOffer(actor, id, data);
    if (area === "deliveries" && id) {
      if (action === "stage") return operateDelivery(actor, id, data);
      if (action === "verify") return verifyCode(actor, id, data);
      if (action === "offer") return offerDelivery(id, actor);
      if (action === "code") {
        const { type, inspection } = z
          .object({
            type: z.enum(["PICKUP", "DROPOFF", "RETURN"]),
            inspection: z.unknown().optional(),
          })
          .strict()
          .parse(data);
        return issueCode(actor, id, type, inspection);
      }
    }
    return missing("Endpoint");
  });
}
