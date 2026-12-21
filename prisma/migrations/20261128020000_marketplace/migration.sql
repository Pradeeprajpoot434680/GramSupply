BEGIN;
-- AlterTable
ALTER TABLE "ShopkeeperProfile" ADD COLUMN     "selectedAddressId" UUID;

-- CreateTable
CREATE TABLE "Cart" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "Cart_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "CartItem" (
    "id" UUID NOT NULL,
    "cartId" UUID NOT NULL,
    "storeProductId" UUID NOT NULL,
    "quantity" INTEGER NOT NULL,
    "priceAtAddition" DECIMAL(12,2) NOT NULL,
    "deliveryCostAtAddition" DECIMAL(12,2) NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "CartItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "WishlistItem" (
    "id" UUID NOT NULL,
    "userId" UUID NOT NULL,
    "storeProductId" UUID NOT NULL,
    "createdAt" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "WishlistItem_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketplaceView" (
    "userId" UUID NOT NULL,
    "storeProductId" UUID NOT NULL,
    "viewedAt" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "MarketplaceView_pkey" PRIMARY KEY ("userId","storeProductId")
);

-- CreateIndex
CREATE UNIQUE INDEX "Cart_userId_key" ON "Cart"("userId");

-- CreateIndex
CREATE INDEX "CartItem_storeProductId_idx" ON "CartItem"("storeProductId");

-- CreateIndex
CREATE UNIQUE INDEX "CartItem_cartId_storeProductId_key" ON "CartItem"("cartId", "storeProductId");

-- CreateIndex
CREATE INDEX "WishlistItem_userId_createdAt_idx" ON "WishlistItem"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "WishlistItem_storeProductId_idx" ON "WishlistItem"("storeProductId");

-- CreateIndex
CREATE UNIQUE INDEX "WishlistItem_userId_storeProductId_key" ON "WishlistItem"("userId", "storeProductId");

-- CreateIndex
CREATE INDEX "MarketplaceView_userId_viewedAt_idx" ON "MarketplaceView"("userId", "viewedAt");

-- CreateIndex
CREATE INDEX "MarketplaceView_storeProductId_idx" ON "MarketplaceView"("storeProductId");

-- CreateIndex
CREATE INDEX "ShopkeeperProfile_selectedAddressId_idx" ON "ShopkeeperProfile"("selectedAddressId");

-- AddForeignKey
ALTER TABLE "ShopkeeperProfile" ADD CONSTRAINT "ShopkeeperProfile_selectedAddressId_fkey" FOREIGN KEY ("selectedAddressId") REFERENCES "Address"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "Cart" ADD CONSTRAINT "Cart_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CartItem" ADD CONSTRAINT "CartItem_cartId_fkey" FOREIGN KEY ("cartId") REFERENCES "Cart"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "CartItem" ADD CONSTRAINT "CartItem_storeProductId_fkey" FOREIGN KEY ("storeProductId") REFERENCES "StoreProduct"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WishlistItem" ADD CONSTRAINT "WishlistItem_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "WishlistItem" ADD CONSTRAINT "WishlistItem_storeProductId_fkey" FOREIGN KEY ("storeProductId") REFERENCES "StoreProduct"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketplaceView" ADD CONSTRAINT "MarketplaceView_userId_fkey" FOREIGN KEY ("userId") REFERENCES "User"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "MarketplaceView" ADD CONSTRAINT "MarketplaceView_storeProductId_fkey" FOREIGN KEY ("storeProductId") REFERENCES "StoreProduct"("id") ON DELETE CASCADE ON UPDATE CASCADE;


ALTER TABLE "CartItem" ADD CONSTRAINT "CartItem_valid" CHECK (
  quantity > 0 AND "priceAtAddition" > 0 AND "deliveryCostAtAddition" >= 0
);
ALTER TABLE "Cart" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "CartItem" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "WishlistItem" ENABLE ROW LEVEL SECURITY;
ALTER TABLE "MarketplaceView" ENABLE ROW LEVEL SECURITY;

CREATE FUNCTION public.gramsupply_eligible_stores(lng double precision, lat double precision, radius_km double precision)
RETURNS TABLE(id uuid, name text, slug text, "distanceKm" double precision)
LANGUAGE sql STABLE SET search_path = pg_catalog, public, extensions AS $nearby$
  SELECT s.id, s.name, s.slug, ST_Distance(s.location, point.geo) / 1000.0
  FROM public."Store" s
  JOIN public."User" u ON u.id=s."ownerId"
  JOIN public."WholesalerProfile" w ON w."userId"=u.id
  CROSS JOIN LATERAL (SELECT ST_SetSRID(ST_MakePoint(lng,lat),4326)::geography AS geo) point
  WHERE s."verificationStatus"='VERIFIED' AND s.status='ACTIVE'
    AND u.role='WHOLESALER' AND u.status='ACTIVE' AND w."verificationStatus"='VERIFIED'
    AND ST_DWithin(s.location, point.geo, radius_km * 1000.0);
$nearby$;
REVOKE EXECUTE ON FUNCTION public.gramsupply_eligible_stores(double precision,double precision,double precision) FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.gramsupply_nearby_stores(lng double precision, lat double precision, radius_km double precision, max_results integer)
RETURNS TABLE(id uuid, name text, slug text, "distanceKm" double precision)
LANGUAGE sql STABLE SET search_path = pg_catalog, public AS $nearby$
  SELECT n.id,n.name,n.slug,n."distanceKm" FROM public.gramsupply_eligible_stores(lng,lat,radius_km) n
  ORDER BY n."distanceKm",n.id LIMIT max_results;
$nearby$;
COMMIT;
