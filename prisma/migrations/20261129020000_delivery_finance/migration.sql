-- CreateEnum
CREATE TYPE "DeliveryStatus" AS ENUM ('PENDING_ASSIGNMENT', 'OFFERED', 'ASSIGNED', 'EN_ROUTE_TO_PICKUP', 'ARRIVED_AT_PICKUP', 'PICKED_UP', 'OUT_FOR_DELIVERY', 'ARRIVED_AT_DROPOFF', 'DELIVERED', 'DELIVERY_FAILED', 'RETURN_REQUIRED', 'RETURNING_TO_STORE', 'RETURNED_TO_STORE', 'CANCELLED');

-- CreateEnum
CREATE TYPE "DeliveryAssignmentStatus" AS ENUM ('OFFERED', 'ACCEPTED', 'DECLINED', 'EXPIRED', 'CANCELLED', 'COMPLETED');

-- CreateEnum
CREATE TYPE "DeliveryAssignmentType" AS ENUM ('AUTOMATIC', 'MANUAL');

-- CreateEnum
CREATE TYPE "DeliveryVerificationType" AS ENUM ('PICKUP', 'DROPOFF', 'RETURN');

-- CreateEnum
CREATE TYPE "DeliveryIssueStatus" AS ENUM ('OPEN', 'REVIEWING', 'RESOLVED');

-- CreateEnum
CREATE TYPE "FinancialAvailability" AS ENUM ('PENDING', 'AVAILABLE', 'PROCESSING', 'SETTLED', 'REVERSED', 'ON_HOLD');

-- CreateEnum
CREATE TYPE "SettlementStatus" AS ENUM ('PENDING', 'PROCESSING', 'COMPLETED', 'FAILED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "SettlementRecipient" AS ENUM ('WHOLESALER', 'DELIVERY_PARTNER');

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "VerificationStatus" ADD VALUE 'UNDER_REVIEW';
ALTER TYPE "VerificationStatus" ADD VALUE 'SUSPENDED';

-- AlterEnum
-- This migration adds more than one value to an enum.
-- With PostgreSQL versions 11 and earlier, this is not possible
-- in a single migration. This can be worked around by creating
-- multiple migrations, each migration adding only one value to
-- the enum.


ALTER TYPE "VehicleType" ADD VALUE 'SCOOTER';
ALTER TYPE "VehicleType" ADD VALUE 'ELECTRIC_SCOOTER';
ALTER TYPE "VehicleType" ADD VALUE 'CARGO_THREE_WHEELER';
ALTER TYPE "VehicleType" ADD VALUE 'PICKUP_TRUCK';

-- AlterTable
ALTER TABLE "DeliveryPersonProfile" ADD COLUMN     "currentLatitude" DOUBLE PRECISION,
ADD COLUMN     "currentLongitude" DOUBLE PRECISION,
ADD COLUMN     "lastOfferedAt" TIMESTAMPTZ(3),
ADD COLUMN     "locationUpdatedAt" TIMESTAMPTZ(3),
ADD COLUMN     "maximumLoadKg" DECIMAL(12,3),
ADD COLUMN     "maximumLoadVolumeCm3" DECIMAL(16,3),
ADD COLUMN     "rejectionReason" TEXT,
ADD COLUMN     "serviceRadiusKm" INTEGER NOT NULL DEFAULT 20,
ADD COLUMN     "totalCompletedDeliveries" INTEGER NOT NULL DEFAULT 0;

-- CreateTable
CREATE TABLE "VehicleCapacity" (
    "id" UUID NOT NULL,
    "vehicleType" "VehicleType" NOT NULL,
    "maximumWeightKg" DECIMAL(12,3) NOT NULL,
    "maximumVolumeCm3" DECIMAL(16,3) NOT NULL,
    "active" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "VehicleCapacity_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Delivery" (
    "returnInspection" JSONB,
    "id" UUID NOT NULL,
    "deliveryNumber" TEXT NOT NULL,
    "status" "DeliveryStatus" NOT NULL DEFAULT 'PENDING_ASSIGNMENT',
    "pickupAddressSnapshot" JSONB NOT NULL,
    "dropoffAddressSnapshot" JSONB NOT NULL,
    "pickupLatitude" DOUBLE PRECISION,
    "pickupLongitude" DOUBLE PRECISION,
    "dropoffLatitude" DOUBLE PRECISION,
    "dropoffLongitude" DOUBLE PRECISION,
    "packageCount" BIGINT NOT NULL,
    "totalWeightGrams" DECIMAL(22,3),
    "totalVolumeCm3" DECIMAL(26,3),
    "estimatedDistanceKm" DECIMAL(10,3),
    "actualDistanceKm" DECIMAL(10,3),
    "distanceCalculationMethod" TEXT NOT NULL,
    "pickupInstructions" TEXT,
    "readyAt" TIMESTAMPTZ(3) NOT NULL,
    "assignedAt" TIMESTAMPTZ(3),
    "pickupArrivalAt" TIMESTAMPTZ(3),
    "pickedUpAt" TIMESTAMPTZ(3),
    "deliveryArrivalAt" TIMESTAMPTZ(3),
    "deliveredAt" TIMESTAMPTZ(3),
    "failedAt" TIMESTAMPTZ(3),
    "cancelledAt" TIMESTAMPTZ(3),
    "deliveryCharge" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "estimatedPartnerPayout" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "finalPartnerPayout" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "orderId" UUID NOT NULL,
    "storeId" UUID NOT NULL,
    "shopkeeperId" UUID NOT NULL,
    "currentDeliveryPartnerId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Delivery_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeliveryAssignment" (
    "id" UUID NOT NULL,
    "assignmentType" "DeliveryAssignmentType" NOT NULL,
    "status" "DeliveryAssignmentStatus" NOT NULL DEFAULT 'OFFERED',
    "estimatedPickupDistanceKm" DECIMAL(10,3) NOT NULL,
    "estimatedDeliveryDistanceKm" DECIMAL(10,3) NOT NULL,
    "payoutPolicySnapshot" JSONB NOT NULL,
    "offeredAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "rejectionReason" TEXT,
    "acceptedAt" TIMESTAMPTZ(3),
    "declinedAt" TIMESTAMPTZ(3),
    "cancelledAt" TIMESTAMPTZ(3),
    "completedAt" TIMESTAMPTZ(3),
    "offeredPayout" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "deliveryId" UUID NOT NULL,
    "deliveryPartnerId" UUID NOT NULL,
    "assignedById" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "DeliveryAssignment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeliveryStatusHistory" (
    "id" UUID NOT NULL,
    "previousStatus" "DeliveryStatus",
    "newStatus" "DeliveryStatus" NOT NULL,
    "actorType" TEXT NOT NULL,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "reason" TEXT,
    "metadata" JSONB,
    "deliveryId" UUID NOT NULL,
    "actorId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeliveryStatusHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeliveryLocation" (
    "id" UUID NOT NULL,
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "accuracyMeters" DOUBLE PRECISION,
    "speed" DOUBLE PRECISION,
    "heading" DOUBLE PRECISION,
    "recordedAt" TIMESTAMPTZ(3) NOT NULL,
    "receivedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "deliveryId" UUID NOT NULL,
    "deliveryPartnerId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeliveryLocation_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeliveryVerification" (
    "id" UUID NOT NULL,
    "verificationType" "DeliveryVerificationType" NOT NULL,
    "codeHash" TEXT NOT NULL,
    "expiresAt" TIMESTAMPTZ(3) NOT NULL,
    "attemptCount" INTEGER NOT NULL DEFAULT 0,
    "maximumAttempts" INTEGER NOT NULL DEFAULT 5,
    "verifiedAt" TIMESTAMPTZ(3),
    "invalidatedAt" TIMESTAMPTZ(3),
    "deliveryId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeliveryVerification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeliveryProof" (
    "id" UUID NOT NULL,
    "proofType" TEXT NOT NULL,
    "storageReference" TEXT,
    "notes" TEXT,
    "latitude" DOUBLE PRECISION,
    "longitude" DOUBLE PRECISION,
    "deliveryId" UUID NOT NULL,
    "uploadedById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "DeliveryProof_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeliveryIssue" (
    "id" UUID NOT NULL,
    "issueType" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "status" "DeliveryIssueStatus" NOT NULL DEFAULT 'OPEN',
    "resolution" TEXT,
    "resolvedAt" TIMESTAMPTZ(3),
    "deliveryId" UUID NOT NULL,
    "reportedById" UUID NOT NULL,
    "resolvedById" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "DeliveryIssue_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeliveryPayoutPolicy" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "vehicleType" "VehicleType",
    "version" INTEGER NOT NULL,
    "effectiveFrom" TIMESTAMPTZ(3) NOT NULL,
    "effectiveTo" TIMESTAMPTZ(3),
    "active" BOOLEAN NOT NULL DEFAULT false,
    "basePayout" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "pickupDistanceRate" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "deliveryDistanceRate" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "weightRate" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "minimumPayout" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "maximumPayout" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "createdById" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "DeliveryPayoutPolicy_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "DeliveryEarning" (
    "id" UUID NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "status" "FinancialAvailability" NOT NULL DEFAULT 'AVAILABLE',
    "payoutPolicySnapshot" JSONB NOT NULL,
    "availableAt" TIMESTAMPTZ(3) NOT NULL,
    "settledAt" TIMESTAMPTZ(3),
    "grossAmount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "adjustmentAmount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "netAmount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "deliveryId" UUID NOT NULL,
    "deliveryPartnerId" UUID NOT NULL,
    "assignmentId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "DeliveryEarning_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SellerPayable" (
    "id" UUID NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "status" "FinancialAvailability" NOT NULL DEFAULT 'AVAILABLE',
    "recognizedAt" TIMESTAMPTZ(3) NOT NULL,
    "availableAt" TIMESTAMPTZ(3) NOT NULL,
    "settledAt" TIMESTAMPTZ(3),
    "grossProductAmount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "commissionAmount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "refundAdjustment" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "otherAdjustment" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "netPayableAmount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "orderId" UUID NOT NULL,
    "storeId" UUID NOT NULL,
    "wholesalerId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "SellerPayable_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Settlement" (
    "id" UUID NOT NULL,
    "settlementNumber" TEXT NOT NULL,
    "recipientType" "SettlementRecipient" NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "status" "SettlementStatus" NOT NULL DEFAULT 'PENDING',
    "provider" TEXT NOT NULL DEFAULT 'LOCAL_SIMULATOR',
    "providerReference" TEXT,
    "idempotencyKey" TEXT NOT NULL,
    "requestedAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "processingAt" TIMESTAMPTZ(3),
    "completedAt" TIMESTAMPTZ(3),
    "failedAt" TIMESTAMPTZ(3),
    "grossAmount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "adjustmentAmount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "netAmount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "recipientUserId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Settlement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "SettlementItem" (
    "active" BOOLEAN NOT NULL DEFAULT true,
    "id" UUID NOT NULL,
    "amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "settlementId" UUID NOT NULL,
    "sellerPayableId" UUID,
    "deliveryEarningId" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "SettlementItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LedgerAccount" (
    "id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LedgerAccount_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LedgerTransaction" (
    "id" UUID NOT NULL,
    "referenceType" TEXT NOT NULL,
    "referenceId" UUID NOT NULL,
    "eventType" TEXT NOT NULL,
    "idempotencyKey" TEXT NOT NULL,
    "description" TEXT NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LedgerTransaction_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "LedgerEntry" (
    "id" UUID NOT NULL,
    "debitAmount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "creditAmount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "transactionId" UUID NOT NULL,
    "accountId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "LedgerEntry_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CashCollection" (
    "id" UUID NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'INR',
    "collectedAt" TIMESTAMPTZ(3) NOT NULL,
    "remittedAt" TIMESTAMPTZ(3),
    "amount" DECIMAL(16,2) NOT NULL DEFAULT 0,
    "deliveryId" UUID NOT NULL,
    "deliveryPartnerId" UUID NOT NULL,
    "remittedById" UUID,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "CashCollection_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "VehicleCapacity_vehicleType_key" ON "VehicleCapacity"("vehicleType");

-- CreateIndex
CREATE UNIQUE INDEX "Delivery_deliveryNumber_key" ON "Delivery"("deliveryNumber");

-- CreateIndex
CREATE INDEX "Delivery_status_readyAt_idx" ON "Delivery"("status", "readyAt");

-- CreateIndex
CREATE INDEX "Delivery_currentDeliveryPartnerId_status_idx" ON "Delivery"("currentDeliveryPartnerId", "status");

-- CreateIndex
CREATE INDEX "Delivery_shopkeeperId_createdAt_idx" ON "Delivery"("shopkeeperId", "createdAt");

-- CreateIndex
CREATE INDEX "Delivery_storeId_status_idx" ON "Delivery"("storeId", "status");

-- CreateIndex
CREATE UNIQUE INDEX "Delivery_orderId_key" ON "Delivery"("orderId");

-- CreateIndex
CREATE INDEX "DeliveryAssignment_deliveryId_createdAt_idx" ON "DeliveryAssignment"("deliveryId", "createdAt");

-- CreateIndex
CREATE INDEX "DeliveryAssignment_deliveryPartnerId_status_idx" ON "DeliveryAssignment"("deliveryPartnerId", "status");

-- CreateIndex
CREATE INDEX "DeliveryAssignment_status_expiresAt_idx" ON "DeliveryAssignment"("status", "expiresAt");

-- CreateIndex
CREATE INDEX "DeliveryStatusHistory_deliveryId_createdAt_idx" ON "DeliveryStatusHistory"("deliveryId", "createdAt");

-- CreateIndex
CREATE INDEX "DeliveryLocation_deliveryId_recordedAt_idx" ON "DeliveryLocation"("deliveryId", "recordedAt");

-- CreateIndex
CREATE INDEX "DeliveryLocation_receivedAt_idx" ON "DeliveryLocation"("receivedAt");

-- CreateIndex
CREATE INDEX "DeliveryVerification_deliveryId_verificationType_createdAt_idx" ON "DeliveryVerification"("deliveryId", "verificationType", "createdAt");

-- CreateIndex
CREATE INDEX "DeliveryProof_deliveryId_createdAt_idx" ON "DeliveryProof"("deliveryId", "createdAt");

-- CreateIndex
CREATE INDEX "DeliveryIssue_status_createdAt_idx" ON "DeliveryIssue"("status", "createdAt");

-- CreateIndex
CREATE INDEX "DeliveryIssue_deliveryId_createdAt_idx" ON "DeliveryIssue"("deliveryId", "createdAt");

-- CreateIndex
CREATE INDEX "DeliveryPayoutPolicy_active_vehicleType_effectiveFrom_idx" ON "DeliveryPayoutPolicy"("active", "vehicleType", "effectiveFrom");

-- CreateIndex
CREATE UNIQUE INDEX "DeliveryPayoutPolicy_name_version_key" ON "DeliveryPayoutPolicy"("name", "version");

-- CreateIndex
CREATE INDEX "DeliveryEarning_deliveryPartnerId_status_availableAt_idx" ON "DeliveryEarning"("deliveryPartnerId", "status", "availableAt");

-- CreateIndex
CREATE UNIQUE INDEX "DeliveryEarning_deliveryId_key" ON "DeliveryEarning"("deliveryId");

-- CreateIndex
CREATE INDEX "SellerPayable_wholesalerId_status_availableAt_idx" ON "SellerPayable"("wholesalerId", "status", "availableAt");

-- CreateIndex
CREATE UNIQUE INDEX "SellerPayable_orderId_key" ON "SellerPayable"("orderId");

-- CreateIndex
CREATE UNIQUE INDEX "Settlement_settlementNumber_key" ON "Settlement"("settlementNumber");

-- CreateIndex
CREATE UNIQUE INDEX "Settlement_providerReference_key" ON "Settlement"("providerReference");

-- CreateIndex
CREATE INDEX "Settlement_recipientUserId_status_createdAt_idx" ON "Settlement"("recipientUserId", "status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "Settlement_recipientUserId_idempotencyKey_key" ON "Settlement"("recipientUserId", "idempotencyKey");

-- CreateIndex
CREATE INDEX "SettlementItem_settlementId_idx" ON "SettlementItem"("settlementId");

-- CreateIndex
CREATE UNIQUE INDEX "LedgerAccount_code_key" ON "LedgerAccount"("code");

-- CreateIndex
CREATE UNIQUE INDEX "LedgerTransaction_idempotencyKey_key" ON "LedgerTransaction"("idempotencyKey");

-- CreateIndex
CREATE INDEX "LedgerTransaction_referenceType_referenceId_idx" ON "LedgerTransaction"("referenceType", "referenceId");

-- CreateIndex
CREATE INDEX "LedgerTransaction_eventType_createdAt_idx" ON "LedgerTransaction"("eventType", "createdAt");

-- CreateIndex
CREATE INDEX "LedgerEntry_transactionId_idx" ON "LedgerEntry"("transactionId");

-- CreateIndex
CREATE INDEX "LedgerEntry_accountId_createdAt_idx" ON "LedgerEntry"("accountId", "createdAt");

-- CreateIndex
CREATE INDEX "CashCollection_deliveryPartnerId_remittedAt_idx" ON "CashCollection"("deliveryPartnerId", "remittedAt");

-- CreateIndex
CREATE UNIQUE INDEX "CashCollection_deliveryId_key" ON "CashCollection"("deliveryId");

-- CreateIndex
CREATE INDEX "DeliveryPersonProfile_verificationStatus_availabilityStatus_idx" ON "DeliveryPersonProfile"("verificationStatus", "availabilityStatus", "locationUpdatedAt");

-- AddForeignKey
ALTER TABLE "Delivery" ADD CONSTRAINT "Delivery_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Delivery" ADD CONSTRAINT "Delivery_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Delivery" ADD CONSTRAINT "Delivery_shopkeeperId_fkey" FOREIGN KEY ("shopkeeperId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Delivery" ADD CONSTRAINT "Delivery_currentDeliveryPartnerId_fkey" FOREIGN KEY ("currentDeliveryPartnerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryAssignment" ADD CONSTRAINT "DeliveryAssignment_deliveryId_fkey" FOREIGN KEY ("deliveryId") REFERENCES "Delivery"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryAssignment" ADD CONSTRAINT "DeliveryAssignment_deliveryPartnerId_fkey" FOREIGN KEY ("deliveryPartnerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryAssignment" ADD CONSTRAINT "DeliveryAssignment_assignedById_fkey" FOREIGN KEY ("assignedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryStatusHistory" ADD CONSTRAINT "DeliveryStatusHistory_deliveryId_fkey" FOREIGN KEY ("deliveryId") REFERENCES "Delivery"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryStatusHistory" ADD CONSTRAINT "DeliveryStatusHistory_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryLocation" ADD CONSTRAINT "DeliveryLocation_deliveryId_fkey" FOREIGN KEY ("deliveryId") REFERENCES "Delivery"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryLocation" ADD CONSTRAINT "DeliveryLocation_deliveryPartnerId_fkey" FOREIGN KEY ("deliveryPartnerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryVerification" ADD CONSTRAINT "DeliveryVerification_deliveryId_fkey" FOREIGN KEY ("deliveryId") REFERENCES "Delivery"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryProof" ADD CONSTRAINT "DeliveryProof_deliveryId_fkey" FOREIGN KEY ("deliveryId") REFERENCES "Delivery"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryProof" ADD CONSTRAINT "DeliveryProof_uploadedById_fkey" FOREIGN KEY ("uploadedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryIssue" ADD CONSTRAINT "DeliveryIssue_deliveryId_fkey" FOREIGN KEY ("deliveryId") REFERENCES "Delivery"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryIssue" ADD CONSTRAINT "DeliveryIssue_reportedById_fkey" FOREIGN KEY ("reportedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryIssue" ADD CONSTRAINT "DeliveryIssue_resolvedById_fkey" FOREIGN KEY ("resolvedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryPayoutPolicy" ADD CONSTRAINT "DeliveryPayoutPolicy_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryEarning" ADD CONSTRAINT "DeliveryEarning_deliveryId_fkey" FOREIGN KEY ("deliveryId") REFERENCES "Delivery"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryEarning" ADD CONSTRAINT "DeliveryEarning_deliveryPartnerId_fkey" FOREIGN KEY ("deliveryPartnerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "DeliveryEarning" ADD CONSTRAINT "DeliveryEarning_assignmentId_fkey" FOREIGN KEY ("assignmentId") REFERENCES "DeliveryAssignment"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SellerPayable" ADD CONSTRAINT "SellerPayable_orderId_fkey" FOREIGN KEY ("orderId") REFERENCES "Order"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SellerPayable" ADD CONSTRAINT "SellerPayable_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SellerPayable" ADD CONSTRAINT "SellerPayable_wholesalerId_fkey" FOREIGN KEY ("wholesalerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Settlement" ADD CONSTRAINT "Settlement_recipientUserId_fkey" FOREIGN KEY ("recipientUserId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SettlementItem" ADD CONSTRAINT "SettlementItem_settlementId_fkey" FOREIGN KEY ("settlementId") REFERENCES "Settlement"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SettlementItem" ADD CONSTRAINT "SettlementItem_sellerPayableId_fkey" FOREIGN KEY ("sellerPayableId") REFERENCES "SellerPayable"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "SettlementItem" ADD CONSTRAINT "SettlementItem_deliveryEarningId_fkey" FOREIGN KEY ("deliveryEarningId") REFERENCES "DeliveryEarning"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LedgerEntry" ADD CONSTRAINT "LedgerEntry_transactionId_fkey" FOREIGN KEY ("transactionId") REFERENCES "LedgerTransaction"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "LedgerEntry" ADD CONSTRAINT "LedgerEntry_accountId_fkey" FOREIGN KEY ("accountId") REFERENCES "LedgerAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CashCollection" ADD CONSTRAINT "CashCollection_deliveryId_fkey" FOREIGN KEY ("deliveryId") REFERENCES "Delivery"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CashCollection" ADD CONSTRAINT "CashCollection_deliveryPartnerId_fkey" FOREIGN KEY ("deliveryPartnerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CashCollection" ADD CONSTRAINT "CashCollection_remittedById_fkey" FOREIGN KEY ("remittedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;


CREATE UNIQUE INDEX "delivery_one_active_offer" ON "DeliveryAssignment" ("deliveryId") WHERE status IN ('OFFERED','ACCEPTED');
CREATE UNIQUE INDEX "delivery_partner_one_active_assignment" ON "DeliveryAssignment" ("deliveryPartnerId") WHERE status = 'ACCEPTED';
CREATE UNIQUE INDEX "settlement_item_active_payable" ON "SettlementItem" ("sellerPayableId") WHERE active AND "sellerPayableId" IS NOT NULL;
CREATE UNIQUE INDEX "settlement_item_active_earning" ON "SettlementItem" ("deliveryEarningId") WHERE active AND "deliveryEarningId" IS NOT NULL;
CREATE UNIQUE INDEX "delivery_verification_one_current" ON "DeliveryVerification" ("deliveryId","verificationType") WHERE "verifiedAt" IS NULL AND "invalidatedAt" IS NULL;
ALTER TABLE "SettlementItem" ADD CONSTRAINT "settlement_item_one_source" CHECK (num_nonnulls("sellerPayableId","deliveryEarningId")=1 AND amount>=0);
ALTER TABLE "LedgerEntry" ADD CONSTRAINT "ledger_entry_valid_side" CHECK (("debitAmount">0 AND "creditAmount"=0) OR ("debitAmount"=0 AND "creditAmount">0));
ALTER TABLE "Delivery" ADD CONSTRAINT "delivery_coordinates_and_amounts_valid" CHECK (
  ("pickupLatitude" IS NULL)=("pickupLongitude" IS NULL) AND ("dropoffLatitude" IS NULL)=("dropoffLongitude" IS NULL)
  AND "pickupLatitude" BETWEEN -90 AND 90 AND "dropoffLatitude" BETWEEN -90 AND 90
  AND "pickupLongitude" BETWEEN -180 AND 180 AND "dropoffLongitude" BETWEEN -180 AND 180
  AND "packageCount">0 AND "deliveryCharge">=0 AND "estimatedPartnerPayout">=0 AND "finalPartnerPayout">=0
);
ALTER TABLE "DeliveryVerification" ADD CONSTRAINT "delivery_verification_attempts_valid" CHECK ("maximumAttempts">0 AND "attemptCount" BETWEEN 0 AND "maximumAttempts");
ALTER TABLE "VehicleCapacity" ADD CONSTRAINT "vehicle_capacity_positive" CHECK ("maximumWeightKg">0 AND "maximumVolumeCm3">0);
ALTER TABLE "DeliveryPayoutPolicy" ADD CONSTRAINT "delivery_payout_policy_valid" CHECK (
  "basePayout">=0 AND "pickupDistanceRate">=0 AND "deliveryDistanceRate">=0 AND "weightRate">=0
  AND "minimumPayout">=0 AND "maximumPayout">="minimumPayout" AND version>0
);
ALTER TABLE "DeliveryEarning" ADD CONSTRAINT "delivery_earning_total" CHECK ("netAmount"="grossAmount"+"adjustmentAmount" AND "netAmount">=0);
ALTER TABLE "SellerPayable" ADD CONSTRAINT "seller_payable_total" CHECK ("netPayableAmount"="grossProductAmount"-"commissionAmount"-"refundAdjustment"+"otherAdjustment" AND "netPayableAmount">=0);
ALTER TABLE "Settlement" ADD CONSTRAINT "settlement_total" CHECK ("netAmount"="grossAmount"+"adjustmentAmount" AND "netAmount">=0);

CREATE FUNCTION public.gramsupply_finance_immutable() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Historical finance and delivery entries are append-only';
END;
$$;
CREATE TRIGGER ledger_transactions_immutable BEFORE UPDATE OR DELETE ON "LedgerTransaction" FOR EACH ROW EXECUTE FUNCTION public.gramsupply_finance_immutable();
CREATE TRIGGER ledger_entries_immutable BEFORE UPDATE OR DELETE ON "LedgerEntry" FOR EACH ROW EXECUTE FUNCTION public.gramsupply_finance_immutable();
CREATE TRIGGER delivery_history_immutable BEFORE UPDATE OR DELETE ON "DeliveryStatusHistory" FOR EACH ROW EXECUTE FUNCTION public.gramsupply_finance_immutable();

CREATE FUNCTION public.gramsupply_ledger_balanced() RETURNS trigger LANGUAGE plpgsql AS $$
DECLARE transaction_id UUID;
BEGIN
  IF TG_TABLE_NAME = 'LedgerTransaction' THEN transaction_id := NEW.id;
  ELSE transaction_id := NEW."transactionId"; END IF;
  IF (SELECT COUNT(*) < 2 OR COALESCE(SUM("debitAmount"-"creditAmount"),0) <> 0 FROM "LedgerEntry" WHERE "transactionId"=transaction_id) THEN
    RAISE EXCEPTION 'Ledger transaction % must contain balanced entries', transaction_id;
  END IF;
  RETURN NEW;
END;
$$;

-- Reconstruct opening postings from immutable Phase 4 records. Future events use the same keys.
INSERT INTO "LedgerAccount" (id,code,name)
SELECT md5('gramsupply-ledger-account:'||code)::uuid, code, replace(lower(code),'_',' ')
FROM unnest(ARRAY['PAYMENT_PROVIDER_CLEARING','CUSTOMER_RECEIVABLE','SELLER_PAYABLE','DEFERRED_DELIVERY_REVENUE',
  'PAYMENT_PROCESSING_EXPENSE','REFUND_PAYABLE']) AS codes(code);

WITH entries AS (
  SELECT 'Order' ref_type,o.id ref_id,CASE WHEN p.method='CASH_ON_DELIVERY' THEN 'COD_RECEIVABLE_CREATED' ELSE 'PAYMENT_CAPTURED' END event,
    o."createdAt" occurred,CASE WHEN p.method='CASH_ON_DELIVERY' THEN 'CUSTOMER_RECEIVABLE' ELSE 'PAYMENT_PROVIDER_CLEARING' END account,
    o."totalAmount" debit,0::numeric credit FROM "PaymentAllocation" a JOIN "Order" o ON o.id=a."orderId" JOIN "Payment" p ON p.id=a."paymentId"
  UNION ALL
  SELECT 'Order',o.id,CASE WHEN p.method='CASH_ON_DELIVERY' THEN 'COD_RECEIVABLE_CREATED' ELSE 'PAYMENT_CAPTURED' END,o."createdAt",x.account,0,x.amount
  FROM "PaymentAllocation" a JOIN "Order" o ON o.id=a."orderId" JOIN "Payment" p ON p.id=a."paymentId"
  CROSS JOIN LATERAL (VALUES ('SELLER_PAYABLE',a."productAmount"),('DEFERRED_DELIVERY_REVENUE',a."deliveryAmount")) x(account,amount)
  UNION ALL
  SELECT 'Refund',r.id,'REFUND_OBLIGATION',r."createdAt",x.account,x.debit,x.credit
  FROM "Refund" r JOIN "Order" o ON o.id=r."orderId"
  CROSS JOIN LATERAL (VALUES ('SELLER_PAYABLE',o."productSubtotal",0::numeric),('DEFERRED_DELIVERY_REVENUE',o."deliverySubtotal",0),('REFUND_PAYABLE',0,r.amount)) x(account,debit,credit)
  UNION ALL
  SELECT 'Refund',r.id,'UNALLOCATED_CAPTURE',r."createdAt",x.account,x.debit,x.credit
  FROM "Refund" r CROSS JOIN LATERAL (VALUES ('PAYMENT_PROVIDER_CLEARING',r.amount,0::numeric),('REFUND_PAYABLE',0,r.amount)) x(account,debit,credit)
  WHERE r."orderId" IS NULL
  UNION ALL
  SELECT 'Refund',r.id,'REFUND_PROCESSED',r."processedAt",x.account,x.debit,x.credit
  FROM "Refund" r CROSS JOIN LATERAL (VALUES ('REFUND_PAYABLE',r.amount,0::numeric),('PAYMENT_PROVIDER_CLEARING',0,r.amount)) x(account,debit,credit)
  WHERE r.status='PROCESSED' AND r."processedAt" IS NOT NULL
  UNION ALL
  SELECT 'Refund',o.id,'COD_RECEIVABLE_REVERSED',COALESCE(o."cancelledAt",o."rejectedAt",o."updatedAt"),x.account,x.debit,x.credit
  FROM "PaymentAllocation" a JOIN "Order" o ON o.id=a."orderId" JOIN "Payment" p ON p.id=a."paymentId"
  CROSS JOIN LATERAL (VALUES ('SELLER_PAYABLE',a."productAmount",0::numeric),('DEFERRED_DELIVERY_REVENUE',a."deliveryAmount",0),('CUSTOMER_RECEIVABLE',0,a."allocatedAmount")) x(account,debit,credit)
  WHERE p.method='CASH_ON_DELIVERY' AND o.status IN ('CANCELLED','REJECTED')
  UNION ALL
  SELECT 'Payment',p.id,'PROVIDER_FEE',p."updatedAt",x.account,x.debit,x.credit
  FROM "Payment" p CROSS JOIN LATERAL (VALUES ('PAYMENT_PROCESSING_EXPENSE',p."gatewayFee",0::numeric),('PAYMENT_PROVIDER_CLEARING',0,p."gatewayFee")) x(account,debit,credit)
  WHERE p."gatewayFee">0
), nonzero AS (
  SELECT *,event||':'||ref_id::text||':' AS key FROM entries WHERE debit<>0 OR credit<>0
), inserted AS (
  INSERT INTO "LedgerTransaction" (id,"referenceType","referenceId","eventType","idempotencyKey",description,"createdAt")
  SELECT DISTINCT md5(key)::uuid,ref_type,ref_id,event,key,replace(lower(event),'_',' '),occurred FROM nonzero
  RETURNING id,"idempotencyKey"
)
INSERT INTO "LedgerEntry" (id,"transactionId","accountId","debitAmount","creditAmount","createdAt")
SELECT md5(e.key||':'||e.account)::uuid,t.id,a.id,e.debit,e.credit,e.occurred
FROM nonzero e JOIN inserted t ON t."idempotencyKey"=e.key JOIN "LedgerAccount" a ON a.code=e.account;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM "LedgerTransaction" t LEFT JOIN "LedgerEntry" e ON e."transactionId"=t.id
    GROUP BY t.id HAVING COUNT(e.id)<2 OR SUM(e."debitAmount"-e."creditAmount")<>0)
  THEN RAISE EXCEPTION 'Opening financial ledger did not balance'; END IF;
END;
$$;

CREATE CONSTRAINT TRIGGER ledger_transaction_balanced AFTER INSERT ON "LedgerTransaction" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.gramsupply_ledger_balanced();
CREATE CONSTRAINT TRIGGER ledger_entry_balanced AFTER INSERT ON "LedgerEntry" DEFERRABLE INITIALLY DEFERRED FOR EACH ROW EXECUTE FUNCTION public.gramsupply_ledger_balanced();
