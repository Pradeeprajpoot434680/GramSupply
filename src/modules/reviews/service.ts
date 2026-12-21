import { PurchaseReviewKind } from "@prisma/client";
import { z } from "zod";
import { db } from "@/lib/db";
import { idSchema, missing, conflict } from "@/lib/trade";
import { rateLimit } from "@/lib/rate-limit";
import { audit } from "@/modules/audit/service";
import { assertRole } from "@/modules/users/policy";
import { withActor, type Actor } from "@/modules/users/repository";

const reviewInput = z
  .object({
    orderId: idSchema,
    kind: z.enum(PurchaseReviewKind),
    subjectId: idSchema,
    rating: z.coerce.number().int().min(1).max(5),
    comment: z.string().trim().min(5).max(1500),
  })
  .strict();
export async function saveReview(actor: Actor, input: unknown) {
  assertRole(actor.role, ["SHOPKEEPER"]);
  const data = reviewInput.parse(input);
  await rateLimit("reviews.save", actor.id, 30, 3600);
  return withActor(actor, async (tx) => {
    const order =
      (await tx.order.findFirst({
        where: {
          id: data.orderId,
          shopkeeperId: actor.id,
          status: "DELIVERED",
        },
        select: {
          id: true,
          storeId: true,
          orderItemByOrder: { select: { masterProductId: true } },
          deliveryByOrder: {
            where: { status: "DELIVERED" },
            select: { id: true },
          },
        },
      })) ?? missing("Completed order");
    const valid =
      data.kind === "PRODUCT"
        ? order.orderItemByOrder.some(
            (row) => row.masterProductId === data.subjectId,
          )
        : data.kind === "STORE"
          ? order.storeId === data.subjectId
          : order.deliveryByOrder.some((row) => row.id === data.subjectId);
    if (!valid) missing("Purchased review subject");
    return tx.purchaseReview.upsert({
      where: {
        reviewerId_orderId_kind_subjectId: {
          reviewerId: actor.id,
          orderId: data.orderId,
          kind: data.kind,
          subjectId: data.subjectId,
        },
      },
      create: { ...data, reviewerId: actor.id },
      update: { rating: data.rating, comment: data.comment, status: "PENDING" },
    });
  });
}
export async function moderateReview(
  actor: Actor,
  id: unknown,
  input: unknown,
) {
  assertRole(actor.role, ["ADMIN"]);
  const reviewId = idSchema.parse(id);
  const { status, revision, reason } = z
    .object({
      status: z.enum(["PUBLISHED", "HIDDEN"]),
      revision: z.iso.datetime(),
      reason: z.string().trim().min(3).max(500),
    })
    .strict()
    .parse(input);
  return withActor(actor, async (tx) => {
    const review =
      (await tx.purchaseReview.findUnique({
        where: { id: reviewId },
        select: { status: true },
      })) ?? missing("Review");
    const result = await tx.purchaseReview.updateMany({
      where: { id: reviewId, updatedAt: new Date(revision) },
      data: { status },
    });
    if (!result.count)
      conflict("The review changed. Reload before moderating it.");
    await audit(tx, actor.id, "REVIEW_MODERATED", "PurchaseReview", reviewId, {
      before: review.status,
      after: status,
      reason,
    });
  });
}
export async function reportReview(actor: Actor, id: unknown, input: unknown) {
  const reviewId = idSchema.parse(id);
  const reason = z.string().trim().min(5).max(500).parse(input);
  await rateLimit("reviews.report", actor.id, 10, 3600);
  return withActor(actor, async (tx) => {
    const review =
      (await tx.purchaseReview.findFirst({
        where: { id: reviewId, status: "PUBLISHED" },
        select: { id: true },
      })) ?? missing("Published review");
    await tx.purchaseReviewReport.createMany({
      data: { reviewId: review.id, reporterId: actor.id, reason },
      skipDuplicates: true,
    });
  });
}
export async function publishedReviews(
  kind: PurchaseReviewKind,
  subjectId: string,
) {
  const where = { kind, subjectId, status: "PUBLISHED" as const };
  const [summary, rows] = await Promise.all([
    db.purchaseReview.aggregate({
      where,
      _avg: { rating: true },
      _count: { rating: true },
    }),
    db.purchaseReview.findMany({
      where,
      select: { id: true, rating: true, comment: true },
      orderBy: { updatedAt: "desc" },
      take: 10,
    }),
  ]);
  return { average: summary._avg.rating, count: summary._count.rating, rows };
}
