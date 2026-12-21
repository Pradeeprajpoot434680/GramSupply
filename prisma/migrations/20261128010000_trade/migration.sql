BEGIN;
CREATE SCHEMA IF NOT EXISTS extensions;
CREATE EXTENSION IF NOT EXISTS postgis WITH SCHEMA extensions;
SET LOCAL search_path = public, extensions;

-- CreateEnum
CREATE TYPE "StoreStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'SUSPENDED', 'TEMPORARILY_CLOSED');

-- CreateEnum
CREATE TYPE "ProductUnit" AS ENUM ('PIECE', 'GRAM', 'KILOGRAM', 'MILLILITER', 'LITER', 'PACKET', 'BOX', 'CARTON', 'BAG', 'BOTTLE', 'DOZEN', 'OTHER');

-- CreateEnum
CREATE TYPE "PackagingType" AS ENUM ('SINGLE', 'PACK', 'BOX', 'CARTON', 'BAG', 'BOTTLE', 'CRATE', 'SACK', 'OTHER');

-- CreateEnum
CREATE TYPE "StoreProductStatus" AS ENUM ('ACTIVE', 'INACTIVE', 'OUT_OF_STOCK', 'DISCONTINUED');

-- CreateEnum
CREATE TYPE "InventoryMovementType" AS ENUM ('INITIAL_STOCK', 'STOCK_IN', 'STOCK_OUT', 'ADJUSTMENT', 'RESERVATION', 'RESERVATION_RELEASE', 'ORDER_FULFILLED', 'RETURN', 'DAMAGED', 'EXPIRED');

-- CreateEnum
CREATE TYPE "ProductRequestStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

-- CreateTable
CREATE TABLE "Store" (
    "id" UUID NOT NULL,
    "ownerId" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "contactName" TEXT NOT NULL,
    "contactPhone" TEXT NOT NULL,
    "contactEmail" TEXT NOT NULL,
    "addressLine1" TEXT NOT NULL,
    "addressLine2" TEXT,
    "village" TEXT,
    "landmark" TEXT,
    "city" TEXT,
    "district" TEXT NOT NULL,
    "state" TEXT NOT NULL,
    "postalCode" TEXT NOT NULL,
    "country" TEXT NOT NULL DEFAULT 'India',
    "latitude" DOUBLE PRECISION NOT NULL,
    "longitude" DOUBLE PRECISION NOT NULL,
    "location" geography(Point,4326) GENERATED ALWAYS AS (ST_SetSRID(ST_MakePoint("longitude","latitude"),4326)::geography) STORED,
    "logoUrl" TEXT,
    "coverImageUrl" TEXT,
    "gstNumber" TEXT,
    "businessLicenseNumber" TEXT,
    "minimumOrderAmount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "verificationStatus" "VerificationStatus" NOT NULL DEFAULT 'PENDING',
    "status" "StoreStatus" NOT NULL DEFAULT 'INACTIVE',
    "rejectionReason" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "verifiedAt" TIMESTAMPTZ(3),
    "verifiedBy" UUID,

    CONSTRAINT "Store_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "StoreOperatingHours" (
    "id" UUID NOT NULL,
    "storeId" UUID NOT NULL,
    "dayOfWeek" INTEGER NOT NULL,
    "openingTime" VARCHAR(5),
    "closingTime" VARCHAR(5),
    "isClosed" BOOLEAN NOT NULL DEFAULT false,

    CONSTRAINT "StoreOperatingHours_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Category" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "imageUrl" TEXT,
    "parentId" UUID,
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Category_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Brand" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "normalizedName" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "description" TEXT,
    "logoUrl" TEXT,
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Brand_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MasterProduct" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "identityKey" TEXT NOT NULL,
    "description" TEXT,
    "categoryId" UUID NOT NULL,
    "brandId" UUID,
    "sku" TEXT NOT NULL,
    "barcode" TEXT,
    "hsnCode" TEXT,
    "baseUnit" "ProductUnit" NOT NULL,
    "unitQuantity" DECIMAL(12,3) NOT NULL,
    "packagingType" "PackagingType" NOT NULL,
    "unitsPerPackage" INTEGER NOT NULL,
    "netWeightGrams" DECIMAL(12,3),
    "grossWeightGrams" DECIMAL(12,3),
    "lengthCm" DECIMAL(12,3),
    "widthCm" DECIMAL(12,3),
    "heightCm" DECIMAL(12,3),
    "mrp" DECIMAL(12,2),
    "taxRate" DECIMAL(5,2),
    "isActive" BOOLEAN NOT NULL DEFAULT true,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,
    "createdBy" UUID NOT NULL,

    CONSTRAINT "MasterProduct_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MasterProductImage" (
    "id" UUID NOT NULL,
    "productId" UUID NOT NULL,
    "imageUrl" TEXT NOT NULL,
    "storagePath" TEXT NOT NULL,
    "altText" TEXT,
    "displayOrder" INTEGER NOT NULL DEFAULT 0,
    "isPrimary" BOOLEAN NOT NULL DEFAULT false,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MasterProductImage_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductDeliveryCost" (
    "productId" UUID NOT NULL,
    "cost" DECIMAL(12,2) NOT NULL,

    CONSTRAINT "ProductDeliveryCost_pkey" PRIMARY KEY ("productId")
);

-- CreateTable
CREATE TABLE "PlatformSetting" (
    "key" TEXT NOT NULL,
    "value" TEXT NOT NULL,
    "description" TEXT,
    "updatedBy" UUID,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "PlatformSetting_pkey" PRIMARY KEY ("key")
);

-- CreateTable
CREATE TABLE "StoreProduct" (
    "id" UUID NOT NULL,
    "storeId" UUID NOT NULL,
    "productId" UUID NOT NULL,
    "sellingPrice" DECIMAL(12,2) NOT NULL,
    "deliveryCost" DECIMAL(12,2) NOT NULL,
    "availableStock" INTEGER NOT NULL DEFAULT 0,
    "reservedStock" INTEGER NOT NULL DEFAULT 0,
    "sellableStock" INTEGER GENERATED ALWAYS AS ("availableStock"-"reservedStock") STORED NOT NULL,
    "minimumOrderQuantity" INTEGER NOT NULL DEFAULT 1,
    "maximumOrderQuantity" INTEGER,
    "lowStockThreshold" INTEGER NOT NULL DEFAULT 5,
    "sellerSku" TEXT,
    "status" "StoreProductStatus" NOT NULL DEFAULT 'ACTIVE',
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "StoreProduct_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "InventoryMovement" (
    "id" UUID NOT NULL,
    "storeProductId" UUID NOT NULL,
    "movementType" "InventoryMovementType" NOT NULL,
    "quantity" INTEGER NOT NULL,
    "previousStock" INTEGER NOT NULL,
    "newStock" INTEGER NOT NULL,
    "reason" TEXT,
    "referenceId" UUID,
    "performedBy" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "InventoryMovement_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductPriceHistory" (
    "id" UUID NOT NULL,
    "storeProductId" UUID NOT NULL,
    "previousPrice" DECIMAL(12,2) NOT NULL,
    "newPrice" DECIMAL(12,2) NOT NULL,
    "changedBy" UUID NOT NULL,
    "reason" TEXT,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProductPriceHistory_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "ProductRequest" (
    "id" UUID NOT NULL,
    "requestedBy" UUID NOT NULL,
    "storeId" UUID NOT NULL,
    "productName" TEXT NOT NULL,
    "description" TEXT,
    "suggestedCategoryId" UUID,
    "suggestedBrandName" TEXT,
    "barcode" TEXT,
    "packagingDetails" TEXT NOT NULL,
    "unitQuantity" DECIMAL(12,3),
    "unitsPerPackage" INTEGER,
    "weightGrams" DECIMAL(12,3),
    "imageUrl" TEXT,
    "status" "ProductRequestStatus" NOT NULL DEFAULT 'PENDING',
    "adminRemarks" TEXT,
    "approvedProductId" UUID,
    "reviewedBy" UUID,
    "reviewedAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "ProductRequest_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "AuditLog" (
    "id" UUID NOT NULL,
    "actorId" UUID NOT NULL,
    "action" TEXT NOT NULL,
    "entityType" TEXT NOT NULL,
    "entityId" TEXT NOT NULL,
    "metadata" JSONB NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "AuditLog_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "Notification" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "type" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "message" TEXT NOT NULL,
    "resourceType" TEXT NOT NULL,
    "resourceId" UUID NOT NULL,
    "readAt" TIMESTAMPTZ(3),
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "Notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "TradeImage" (
    "id" UUID NOT NULL,
    "kind" TEXT NOT NULL,
    "resourceId" UUID NOT NULL,
    "storagePath" TEXT NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "TradeImage_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "Store_slug_key" ON "Store"("slug");

-- CreateIndex
CREATE INDEX "Store_ownerId_createdAt_idx" ON "Store"("ownerId", "createdAt");

-- CreateIndex
CREATE INDEX "Store_verificationStatus_status_createdAt_idx" ON "Store"("verificationStatus", "status", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "StoreOperatingHours_storeId_dayOfWeek_key" ON "StoreOperatingHours"("storeId", "dayOfWeek");

-- CreateIndex
CREATE UNIQUE INDEX "Category_slug_key" ON "Category"("slug");

-- CreateIndex
CREATE INDEX "Category_parentId_displayOrder_idx" ON "Category"("parentId", "displayOrder");

-- CreateIndex
CREATE UNIQUE INDEX "Brand_normalizedName_key" ON "Brand"("normalizedName");

-- CreateIndex
CREATE UNIQUE INDEX "Brand_slug_key" ON "Brand"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "MasterProduct_slug_key" ON "MasterProduct"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "MasterProduct_identityKey_key" ON "MasterProduct"("identityKey");

-- CreateIndex
CREATE UNIQUE INDEX "MasterProduct_sku_key" ON "MasterProduct"("sku");

-- CreateIndex
CREATE UNIQUE INDEX "MasterProduct_barcode_key" ON "MasterProduct"("barcode");

-- CreateIndex
CREATE INDEX "MasterProduct_categoryId_isActive_name_idx" ON "MasterProduct"("categoryId", "isActive", "name");

-- CreateIndex
CREATE INDEX "MasterProduct_brandId_isActive_idx" ON "MasterProduct"("brandId", "isActive");

-- CreateIndex
CREATE INDEX "MasterProduct_isActive_createdAt_idx" ON "MasterProduct"("isActive", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "MasterProductImage_storagePath_key" ON "MasterProductImage"("storagePath");

-- CreateIndex
CREATE INDEX "MasterProductImage_productId_displayOrder_idx" ON "MasterProductImage"("productId", "displayOrder");

-- CreateIndex
CREATE INDEX "StoreProduct_productId_idx" ON "StoreProduct"("productId");

-- CreateIndex
CREATE INDEX "StoreProduct_storeId_status_createdAt_idx" ON "StoreProduct"("storeId", "status", "createdAt");

-- CreateIndex
CREATE INDEX "StoreProduct_storeId_sellingPrice_idx" ON "StoreProduct"("storeId", "sellingPrice");

-- CreateIndex
CREATE UNIQUE INDEX "StoreProduct_storeId_productId_key" ON "StoreProduct"("storeId", "productId");

-- CreateIndex
CREATE UNIQUE INDEX "StoreProduct_storeId_sellerSku_key" ON "StoreProduct"("storeId", "sellerSku");

-- CreateIndex
CREATE INDEX "InventoryMovement_storeProductId_createdAt_idx" ON "InventoryMovement"("storeProductId", "createdAt");

-- CreateIndex
CREATE INDEX "ProductPriceHistory_storeProductId_createdAt_idx" ON "ProductPriceHistory"("storeProductId", "createdAt");

-- CreateIndex
CREATE INDEX "ProductRequest_requestedBy_createdAt_idx" ON "ProductRequest"("requestedBy", "createdAt");

-- CreateIndex
CREATE INDEX "ProductRequest_status_createdAt_idx" ON "ProductRequest"("status", "createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_entityType_entityId_createdAt_idx" ON "AuditLog"("entityType", "entityId", "createdAt");

-- CreateIndex
CREATE INDEX "AuditLog_createdAt_idx" ON "AuditLog"("createdAt");

-- CreateIndex
CREATE INDEX "Notification_userId_readAt_createdAt_idx" ON "Notification"("userId", "readAt", "createdAt");

-- CreateIndex
CREATE UNIQUE INDEX "TradeImage_storagePath_key" ON "TradeImage"("storagePath");

-- CreateIndex
CREATE INDEX "TradeImage_kind_resourceId_idx" ON "TradeImage"("kind", "resourceId");

-- AddForeignKey
ALTER TABLE "Store" ADD CONSTRAINT "Store_ownerId_fkey" FOREIGN KEY ("ownerId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Store" ADD CONSTRAINT "Store_verifiedBy_fkey" FOREIGN KEY ("verifiedBy") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoreOperatingHours" ADD CONSTRAINT "StoreOperatingHours_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Category" ADD CONSTRAINT "Category_parentId_fkey" FOREIGN KEY ("parentId") REFERENCES "Category"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MasterProduct" ADD CONSTRAINT "MasterProduct_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "Category"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MasterProduct" ADD CONSTRAINT "MasterProduct_brandId_fkey" FOREIGN KEY ("brandId") REFERENCES "Brand"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MasterProduct" ADD CONSTRAINT "MasterProduct_createdBy_fkey" FOREIGN KEY ("createdBy") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MasterProductImage" ADD CONSTRAINT "MasterProductImage_productId_fkey" FOREIGN KEY ("productId") REFERENCES "MasterProduct"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductDeliveryCost" ADD CONSTRAINT "ProductDeliveryCost_productId_fkey" FOREIGN KEY ("productId") REFERENCES "MasterProduct"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "PlatformSetting" ADD CONSTRAINT "PlatformSetting_updatedBy_fkey" FOREIGN KEY ("updatedBy") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoreProduct" ADD CONSTRAINT "StoreProduct_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "StoreProduct" ADD CONSTRAINT "StoreProduct_productId_fkey" FOREIGN KEY ("productId") REFERENCES "MasterProduct"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryMovement" ADD CONSTRAINT "InventoryMovement_storeProductId_fkey" FOREIGN KEY ("storeProductId") REFERENCES "StoreProduct"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "InventoryMovement" ADD CONSTRAINT "InventoryMovement_performedBy_fkey" FOREIGN KEY ("performedBy") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductPriceHistory" ADD CONSTRAINT "ProductPriceHistory_storeProductId_fkey" FOREIGN KEY ("storeProductId") REFERENCES "StoreProduct"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductPriceHistory" ADD CONSTRAINT "ProductPriceHistory_changedBy_fkey" FOREIGN KEY ("changedBy") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductRequest" ADD CONSTRAINT "ProductRequest_requestedBy_fkey" FOREIGN KEY ("requestedBy") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductRequest" ADD CONSTRAINT "ProductRequest_storeId_fkey" FOREIGN KEY ("storeId") REFERENCES "Store"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductRequest" ADD CONSTRAINT "ProductRequest_suggestedCategoryId_fkey" FOREIGN KEY ("suggestedCategoryId") REFERENCES "Category"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductRequest" ADD CONSTRAINT "ProductRequest_approvedProductId_fkey" FOREIGN KEY ("approvedProductId") REFERENCES "MasterProduct"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProductRequest" ADD CONSTRAINT "ProductRequest_reviewedBy_fkey" FOREIGN KEY ("reviewedBy") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "AuditLog" ADD CONSTRAINT "AuditLog_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Notification" ADD CONSTRAINT "Notification_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;


CREATE INDEX "Store_active_location_gist" ON "Store" USING GiST ("location") WHERE "verificationStatus" = 'VERIFIED' AND "status" = 'ACTIVE';
CREATE UNIQUE INDEX "MasterProduct_one_primary_image" ON "MasterProductImage" ("productId") WHERE "isPrimary";
ALTER TABLE "Store" ADD CONSTRAINT "Store_valid_coordinates" CHECK ("latitude" BETWEEN -90 AND 90 AND "longitude" BETWEEN -180 AND 180),
  ADD CONSTRAINT "Store_nonnegative_minimum" CHECK ("minimumOrderAmount" >= 0),
  ADD CONSTRAINT "Store_active_verified" CHECK ("status" <> 'ACTIVE' OR "verificationStatus" = 'VERIFIED');
ALTER TABLE "StoreOperatingHours" ADD CONSTRAINT "Store_valid_hours" CHECK (
  "dayOfWeek" BETWEEN 0 AND 6 AND
  (("isClosed" AND "openingTime" IS NULL AND "closingTime" IS NULL) OR
    (NOT "isClosed" AND "openingTime" IS NOT NULL AND "closingTime" IS NOT NULL
     AND "openingTime" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$'
     AND "closingTime" ~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' AND "openingTime" < "closingTime")));
ALTER TABLE "ProductDeliveryCost" ADD CONSTRAINT "DeliveryCost_nonnegative" CHECK (cost >= 0);
ALTER TABLE "PlatformSetting" ADD CONSTRAINT "PlatformSetting_default_cost_format" CHECK (
  key <> 'DEFAULT_PRODUCT_DELIVERY_COST' OR value ~ '^[0-9]{1,10}([.][0-9]{1,2})?$');
ALTER TABLE "MasterProduct" ADD CONSTRAINT "MasterProduct_package_values" CHECK (
  "unitQuantity" > 0 AND "unitsPerPackage" > 0 AND ("packagingType" <> 'SINGLE' OR "unitsPerPackage" = 1)
  AND "netWeightGrams" > 0 AND "grossWeightGrams" > 0 AND "grossWeightGrams" >= "netWeightGrams"
  AND "lengthCm" > 0 AND "widthCm" > 0 AND "heightCm" > 0 AND mrp >= 0 AND "taxRate" BETWEEN 0 AND 100);
ALTER TABLE "StoreProduct" ADD CONSTRAINT "Listing_valid_price" CHECK ("sellingPrice" > 0 AND "deliveryCost" >= 0),
  ADD CONSTRAINT "Listing_valid_stock" CHECK ("availableStock" >= 0 AND "reservedStock" BETWEEN 0 AND "availableStock" AND "lowStockThreshold" >= 0),
  ADD CONSTRAINT "Listing_valid_order_limits" CHECK ("minimumOrderQuantity" >= 1 AND ("maximumOrderQuantity" IS NULL OR "maximumOrderQuantity" >= "minimumOrderQuantity"));
ALTER TABLE "InventoryMovement" ADD CONSTRAINT "Movement_nonnegative_quantities" CHECK (quantity >= 0 AND "previousStock" >= 0 AND "newStock" >= 0);

CREATE FUNCTION public.gramsupply_immutable_history() RETURNS trigger LANGUAGE plpgsql AS $immutable$
BEGIN
  RAISE EXCEPTION 'Marketplace history is append-only';
END
$immutable$;
CREATE TRIGGER "InventoryMovement_immutable" BEFORE UPDATE OR DELETE ON "InventoryMovement" FOR EACH ROW EXECUTE FUNCTION public.gramsupply_immutable_history();
CREATE TRIGGER "ProductPriceHistory_immutable" BEFORE UPDATE OR DELETE ON "ProductPriceHistory" FOR EACH ROW EXECUTE FUNCTION public.gramsupply_immutable_history();
CREATE TRIGGER "AuditLog_immutable" BEFORE UPDATE OR DELETE ON "AuditLog" FOR EACH ROW EXECUTE FUNCTION public.gramsupply_immutable_history();

CREATE FUNCTION public.gramsupply_nearby_stores(lng double precision, lat double precision, radius_km double precision, max_results integer)
RETURNS TABLE(id uuid, name text, slug text, "distanceKm" double precision)
LANGUAGE sql STABLE SET search_path = pg_catalog, public, extensions AS $nearby$
  SELECT s.id, s.name, s.slug, ST_Distance(s.location, point.geo) / 1000.0
  FROM public."Store" s
  JOIN public."User" u ON u.id=s."ownerId"
  JOIN public."WholesalerProfile" w ON w."userId"=u.id
  CROSS JOIN LATERAL (SELECT ST_SetSRID(ST_MakePoint(lng,lat),4326)::geography AS geo) point
  WHERE s."verificationStatus"='VERIFIED' AND s.status='ACTIVE'
    AND u.role='WHOLESALER' AND u.status='ACTIVE' AND w."verificationStatus"='VERIFIED'
    AND ST_DWithin(s.location, point.geo, radius_km * 1000.0)
  ORDER BY 4, s.id LIMIT max_results;
$nearby$;
REVOKE EXECUTE ON FUNCTION public.gramsupply_nearby_stores(double precision,double precision,double precision,integer) FROM PUBLIC;

INSERT INTO "PlatformSetting" (key,value,description,"updatedAt") VALUES
  ('DEFAULT_PRODUCT_DELIVERY_COST','10.00','Development delivery charge per sellable package',now());

DO $rls$
DECLARE relation text;
BEGIN
  FOREACH relation IN ARRAY ARRAY['Store','StoreOperatingHours','Category','Brand','MasterProduct','MasterProductImage','ProductDeliveryCost',
    'PlatformSetting','StoreProduct','InventoryMovement','ProductPriceHistory','ProductRequest','AuditLog','Notification','TradeImage']
  LOOP
    EXECUTE format('ALTER TABLE public.%I ENABLE ROW LEVEL SECURITY', relation);
  END LOOP;
END
$rls$;
COMMIT;
