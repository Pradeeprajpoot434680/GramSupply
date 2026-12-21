-- CreateEnum
CREATE TYPE "CancellationReviewStatus" AS ENUM ('PENDING', 'APPROVED', 'DECLINED');

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "cancellationRequestReason" TEXT,
ADD COLUMN     "cancellationRequestedAt" TIMESTAMPTZ(3),
ADD COLUMN     "cancellationReviewStatus" "CancellationReviewStatus",
ADD COLUMN     "cancellationReviewedAt" TIMESTAMPTZ(3);

ALTER TABLE "Order" ADD CONSTRAINT "order_cancellation_review_valid" CHECK (COALESCE((
  ("cancellationReviewStatus" IS NULL AND "cancellationRequestedAt" IS NULL AND "cancellationRequestReason" IS NULL AND "cancellationReviewedAt" IS NULL)
  OR ("cancellationReviewStatus" = 'PENDING' AND "cancellationRequestedAt" IS NOT NULL AND "cancellationRequestReason" IS NOT NULL AND "cancellationReviewedAt" IS NULL)
  OR ("cancellationReviewStatus" IN ('APPROVED', 'DECLINED') AND "cancellationRequestedAt" IS NOT NULL AND "cancellationRequestReason" IS NOT NULL AND "cancellationReviewedAt" IS NOT NULL)
), false));
CREATE INDEX "Order_pending_cancellation_idx" ON "Order" ("cancellationRequestedAt") WHERE "cancellationReviewStatus" = 'PENDING';
