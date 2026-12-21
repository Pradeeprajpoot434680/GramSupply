-- CreateEnum
CREATE TYPE "PurchaseReviewKind" AS ENUM ('PRODUCT', 'STORE', 'DELIVERY');

-- CreateEnum
CREATE TYPE "PurchaseReviewStatus" AS ENUM ('PENDING', 'PUBLISHED', 'HIDDEN');

-- CreateTable
CREATE TABLE "PurchaseReview" (
    "id" UUID NOT NULL,
    "reviewerId" UUID NOT NULL,
    "orderId" UUID NOT NULL,
    "kind" "PurchaseReviewKind" NOT NULL,
    "subjectId" UUID NOT NULL,
    "rating" INTEGER NOT NULL,
    "comment" TEXT NOT NULL,
    "status" "PurchaseReviewStatus" NOT NULL DEFAULT 'PENDING',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "PurchaseReview_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "PurchaseReviewReport" (
    "id" UUID NOT NULL,
    "reviewId" UUID NOT NULL,
    "reporterId" UUID NOT NULL,
    "reason" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PurchaseReviewReport_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "PurchaseReview_kind_subjectId_status_idx" ON "PurchaseReview"("kind", "subjectId", "status");

-- CreateIndex
CREATE INDEX "PurchaseReview_status_updatedAt_idx" ON "PurchaseReview"("status", "updatedAt");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseReview_reviewerId_orderId_kind_subjectId_key" ON "PurchaseReview"("reviewerId", "orderId", "kind", "subjectId");

-- CreateIndex
CREATE UNIQUE INDEX "PurchaseReviewReport_reviewId_reporterId_key" ON "PurchaseReviewReport"("reviewId", "reporterId");

-- AddForeignKey
ALTER TABLE "PurchaseReview" ADD CONSTRAINT "PurchaseReview_reviewerId_fkey" FOREIGN KEY ("reviewerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseReview" ADD CONSTRAINT "PurchaseReview_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseReviewReport" ADD CONSTRAINT "PurchaseReviewReport_reviewId_fkey" FOREIGN KEY ("reviewId") REFERENCES "PurchaseReview"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PurchaseReviewReport" ADD CONSTRAINT "PurchaseReviewReport_reporterId_fkey" FOREIGN KEY ("reporterId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


ALTER TABLE "PurchaseReview" ADD CONSTRAINT "PurchaseReview_rating_range" CHECK (rating BETWEEN 1 AND 5);
CREATE TRIGGER purchase_review_reports_immutable BEFORE UPDATE OR DELETE ON "PurchaseReviewReport" FOR EACH ROW EXECUTE FUNCTION public.gramsupply_immutable_history();

-- Server-side Prisma uses the project's authorized database role. No direct browser policies are added.
DO $$
DECLARE relation_name text;
BEGIN
 FOREACH relation_name IN ARRAY ARRAY[
 'CheckoutSession','Order','OrderItem','InventoryReservation','Payment','PaymentAttempt','PaymentAllocation',
 'PaymentWebhookEvent','Refund','OrderStatusHistory','Invoice','Delivery','DeliveryAssignment','DeliveryStatusHistory',
 'DeliveryLocation','DeliveryVerification','DeliveryProof','DeliveryIssue','DeliveryPayoutPolicy','DeliveryEarning',
 'SellerPayable','Settlement','SettlementItem','LedgerAccount','LedgerTransaction','LedgerEntry','CashCollection',
 'SupportTicket','SupportMessage','SupportStatusHistory','JobExecution','OperationRateLimit','PurchaseReview','PurchaseReviewReport'
 ]
 LOOP
   EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY',relation_name);
 END LOOP;
END;
$$;
