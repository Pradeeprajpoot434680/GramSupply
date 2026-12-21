import { randomUUID } from "node:crypto";
import { describe, beforeAll, afterAll, expect, it } from "vitest";
import type { Actor } from "@/modules/users/repository";
import { storeInput, productInput, listingInput } from "./trade-fixtures";
import { address } from "./fixtures";
import sharp from "sharp";

const url = process.env.TEST_DATABASE_URL;
describe.skipIf(!url)("isolated Phase 3 marketplace integration", () => {
  let db: (typeof import("@/lib/db"))["db"];
  let location: typeof import("@/modules/marketplace/location"),
    market: typeof import("@/modules/marketplace/repository");
  let storeService: typeof import("@/modules/stores/service");
  let cart: typeof import("@/modules/cart/service"),
    wishlist: typeof import("@/modules/wishlist/service");
  let browse: typeof import("@/modules/marketplace/service"),
    sellerListings: typeof import("@/modules/store-products/service");
  let shop: Actor,
    other: Actor,
    seller: Actor,
    admin: Actor,
    near: string,
    second: string,
    far: string,
    pending: string,
    category: string,
    brand: string;
  let first: string,
    otherOffer: string,
    packDifferent: string,
    farOffer: string,
    sku: string;
  let ownAddress: string, otherAddress: string, itemId: string;
  const mark = randomUUID().slice(0, 8);
  const point = { latitude: 26.4499, longitude: 74.6399, radius: 20 };

  beforeAll(async () => {
    const parsed = new URL(url!);
    if (
      parsed.pathname !== "/gramsupply_test" ||
      !["127.0.0.1", "localhost", "[::1]"].includes(parsed.hostname) ||
      url === process.env.DATABASE_URL ||
      url === process.env.DIRECT_URL
    )
      throw new Error("Use a separate loopback gramsupply_test database.");
    process.env.DATABASE_URL = url;
    ({ db } = await import("@/lib/db"));
    const [identity] = await db.$queryRaw<
      { database: string }[]
    >`SELECT current_database() AS database`;
    expect(identity.database).toBe("gramsupply_test");
    [location, market, storeService, cart, wishlist, browse, sellerListings] =
      await Promise.all([
        import("@/modules/marketplace/location"),
        import("@/modules/marketplace/repository"),
        import("@/modules/stores/service"),
        import("@/modules/cart/service"),
        import("@/modules/wishlist/service"),
        import("@/modules/marketplace/service"),
        import("@/modules/store-products/service"),
      ]);
    const actor = (role: Actor["role"], suffix: string) =>
      db.user.create({
        data: {
          role,
          email: `${mark}-market-${suffix}@example.test`,
          name: suffix,
          passwordHash: "fixture-only",
          ...(role === "SHOPKEEPER"
            ? { shopkeeper: { create: {} } }
            : role === "WHOLESALER"
              ? { wholesaler: { create: { onboardingCompleted: true } } }
              : {}),
        },
        select: { id: true, role: true },
      });
    [shop, other, seller, admin] = await Promise.all([
      actor("SHOPKEEPER", "shop"),
      actor("SHOPKEEPER", "other"),
      actor("WHOLESALER", "seller"),
      actor("ADMIN", "admin"),
    ]);
    const { saveAddress } = await import("@/modules/addresses/service");
    ownAddress = (
      await saveAddress(shop, {
        ...address,
        latitude: String(point.latitude),
        longitude: String(point.longitude),
      })
    ).id;
    otherAddress = (await saveAddress(other, address)).id;
    await storeService.verifyWholesaler(admin, seller.id);
    [near, second, far, pending] = await Promise.all([
      storeService.saveStore(seller, storeInput(`Market centre ${mark}`)),
      storeService.saveStore(
        seller,
        storeInput(`Market adjacent ${mark}`, 26.48, 74.67),
      ),
      storeService.saveStore(
        seller,
        storeInput(`Market far ${mark}`, 27.4, 75.7),
      ),
      storeService.saveStore(
        seller,
        storeInput(`Market pending ${mark}`, 26.45, 74.649),
      ),
    ]).then((stores) => stores.map((store) => store.id));
    for (const id of [near, second, far])
      await storeService.reviewStore(admin, id, { operation: "APPROVE" });
    const { saveCategory, saveBrand, saveProduct } =
      await import("@/modules/catalog/service");
    category = (
      await saveCategory(admin, {
        name: `Biscuit category ${mark}`,
        slug: `biscuit-${mark}`,
        isActive: true,
        displayOrder: 0,
      })
    ).id;
    brand = (
      await saveBrand(admin, {
        name: `CrunchCo ${mark}`,
        slug: `crunch-${mark}`,
        isActive: true,
      })
    ).id;
    sku = `MKT-${mark.toUpperCase()}`;
    const master = await saveProduct(admin, {
      ...productInput(category, sku),
      brandId: brand,
      name: `Cardamom biscuit ${mark}`,
    });
    const pack = await saveProduct(admin, {
      ...productInput(category, `${sku}-PACK`),
      brandId: brand,
      name: master.name,
      unitsPerPackage: 12,
      packagingType: "PACK",
    });
    const { updateProductDeliveryCost } =
      await import("@/modules/delivery-pricing/service");
    await updateProductDeliveryCost(admin, master.id, "0");
    [first, otherOffer, packDifferent, farOffer] = await Promise.all([
      sellerListings.createListing(seller, near, {
        ...listingInput(master.id, 20),
        minimumOrderQuantity: 2,
        maximumOrderQuantity: 10,
      }),
      sellerListings.createListing(seller, second, {
        ...listingInput(master.id),
        sellingPrice: "430",
      }),
      sellerListings.createListing(seller, second, {
        ...listingInput(pack.id),
        sellingPrice: "200",
      }),
      sellerListings.createListing(seller, far, listingInput(master.id)),
    ]).then((rows) => rows.map((row) => row.id));
  });
  afterAll(async () => {
    await db?.$disconnect();
  });
  it("persists radius and address, rejects another user’s address and invalid coordinates", async () => {
    expect((await location.marketplaceLocation(shop.id)).radius).toBe(20);
    expect((await location.marketplaceLocation(other.id)).point).toBeNull();
    await expect(
      location.saveMarketplaceLocation(shop, {
        mode: "select",
        addressId: otherAddress,
      }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      location.saveMarketplaceLocation(shop, {
        mode: "pin",
        addressId: ownAddress,
        coordinates: { latitude: 110, longitude: 74 },
      }),
    ).rejects.toThrow();
    await expect(location.setMarketplaceRadius(shop, "4")).rejects.toThrow();
    await location.saveMarketplaceLocation(shop, {
      mode: "select",
      addressId: ownAddress,
      radius: "5",
    });
    expect((await location.marketplaceLocation(shop.id)).point).toEqual({
      ...point,
      radius: 5,
    });
    await location.setMarketplaceRadius(shop, "20");
  });
  it("paginates geography, scopes category availability, and excludes ineligible sellers", async () => {
    const result = await market.marketStores(point, {
      q: mark,
      pageSize: "1",
      category: `biscuit-${mark}`,
    });
    expect(result.items.map((store) => store.id)).toEqual([near]);
    expect(result.pagination.totalItems).toBe(2);
    expect(
      (await market.marketStores(point, { q: mark, pageSize: "1", page: "2" }))
        .items[0].id,
    ).toBe(second);
    await db.user.update({
      where: { id: seller.id },
      data: { status: "SUSPENDED" },
    });
    try {
      expect((await market.marketStores(point, { q: mark })).items).toEqual([]);
    } finally {
      await db.user.update({
        where: { id: seller.id },
        data: { status: "ACTIVE" },
      });
    }
    expect(
      (await market.marketStores(point, { q: mark })).items.map(
        (store) => store.id,
      ),
    ).not.toContain(pending);
  });
  it("searches indexed sellers and master fields, and compares exact packages only", async () => {
    for (const q of [
      `CARDAMOM ${mark}`,
      sku,
      `crunchco ${mark}`,
      `biscuit category ${mark}`,
    ])
      expect(
        (await market.marketProducts(point, { q })).items.map(
          (item) => item.id,
        ),
      ).toContain(first);
    const scoped = await market.marketProducts(
      point,
      { q: sku, pageSize: "1" },
      { storeId: second },
    );
    expect(scoped.pagination.totalItems).toBe(2);
    expect(scoped.items[0].store.id).toBe(second);
    expect(
      (await market.marketProducts(point, { q: sku })).items.map(
        (item) => item.id,
      ),
    ).not.toContain(farOffer);
    const alternatives = await browse.alternativeOffers(point, first);
    expect(alternatives.items.map((item) => item.id)).toEqual([otherOffer]);
    expect(alternatives.items.map((item) => item.id)).not.toContain(
      packDifferent,
    );
  });
  it("merges simultaneous additions, validates quantities and ownership, and keeps stock unchanged", async () => {
    await expect(
      cart.addToCart(seller, { listingId: first, quantity: 2 }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      cart.addToCart(shop, { listingId: first, quantity: 1 }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    await expect(
      cart.addToCart(shop, { listingId: farOffer, quantity: 3 }),
    ).rejects.toMatchObject({ code: "CONFLICT" });
    await Promise.all(
      Array.from({ length: 3 }, () =>
        cart.addToCart(shop, { listingId: first, quantity: 2 }),
      ),
    );
    const rows = await db.cartItem.findMany({
      where: { cart: { userId: shop.id } },
    });
    expect(rows.map((row) => row.quantity)).toEqual([6]);
    itemId = rows[0].id;
    await expect(
      cart.addToCart(shop, { listingId: first, quantity: 6 }),
    ).rejects.toThrow(/at most/);
    await expect(
      cart.updateCartLine(other, itemId, { quantity: 4 }),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      cart.updateCartLine(shop, itemId, { quantity: 21 }),
    ).rejects.toThrow(/Only 20/);
    await cart.updateCartLine(shop, itemId, { quantity: 3 });
    await cart.addToCart(shop, { listingId: otherOffer, quantity: 1 });
    const result = await cart.validateCart(shop);
    expect(result.groups.map((group) => group.items.length)).toEqual([1, 1]);
    expect(result.pricing.total.toFixed(2)).toBe("1780.00");
    expect(result.groups[1].minimumRemaining.toFixed(2)).toBe("70.00");
    expect(
      await db.storeProduct.findUnique({
        where: { id: first },
        select: { availableStock: true, reservedStock: true },
      }),
    ).toEqual({ availableStock: 20, reservedStock: 0 });
  });
  it("revalidates prices, shipping, stock, suspension, and location without deleting lines", async () => {
    const { updateProductDeliveryCost } =
      await import("@/modules/delivery-pricing/service");
    const product = await db.storeProduct.findUniqueOrThrow({
      where: { id: first },
      select: { productId: true },
    });
    await updateProductDeliveryCost(admin, product.productId, "15.25");
    await sellerListings.editStoreListing(seller, near, first, {
      sellingPrice: "460",
      minimumOrderQuantity: 2,
      maximumOrderQuantity: 10,
      lowStockThreshold: 5,
    });
    let result = await cart.validateCart(shop);
    expect(result.groups[0].items[0]).toMatchObject({
      priceChanged: true,
      deliveryChanged: true,
    });
    expect(result.pricing.total.toFixed(2)).toBe("1871.00");
    await storeService.reviewStore(admin, near, { operation: "SUSPEND" });
    expect(
      (await cart.validateCart(shop)).groups[0].items[0].issues.join(),
    ).toMatch(/unavailable/);
    await storeService.reviewStore(admin, near, { operation: "REACTIVATE" });
    const { changeStock } = await import("@/modules/inventory/service");
    await changeStock(seller, near, first, {
      operation: "ADJUSTMENT",
      quantity: 0,
      reason: "Test stockout",
    });
    expect(
      (await cart.validateCart(shop)).groups[0].items[0].issues.join(),
    ).toMatch(/Only 0/);
    await changeStock(seller, near, first, {
      operation: "STOCK_IN",
      quantity: 20,
      reason: "Restore",
    });
    await location.saveMarketplaceLocation(shop, {
      mode: "pin",
      addressId: ownAddress,
      coordinates: { latitude: 20, longitude: 70 },
    });
    result = await cart.validateCart(shop);
    expect(result.groups.flatMap((group) => group.items)).toHaveLength(2);
    expect(result.groups[0].items[0].issues.join()).toMatch(/outside/);
    await location.saveMarketplaceLocation(shop, {
      mode: "pin",
      addressId: ownAddress,
      coordinates: { latitude: point.latitude, longitude: point.longitude },
    });
  });
  it("preserves saved rows and atomically moves between wishlist and cart", async () => {
    await wishlist.setWishlist(shop, first, "save");
    await wishlist.setWishlist(shop, first, "save");
    const saved = (await wishlist.savedListings(shop)).items[0];
    expect(await db.wishlistItem.count({ where: { userId: shop.id } })).toBe(1);
    await expect(wishlist.moveToCart(other, saved.id)).rejects.toMatchObject({
      code: "NOT_FOUND",
    });
    await storeService.reviewStore(admin, near, { operation: "SUSPEND" });
    await expect(wishlist.moveToCart(shop, saved.id)).rejects.toMatchObject({
      code: "CONFLICT",
    });
    expect(
      (await wishlist.savedListings(shop)).items[0].issues.length,
    ).toBeGreaterThan(0);
    await storeService.reviewStore(admin, near, { operation: "REACTIVATE" });
    await wishlist.moveToCart(shop, saved.id);
    expect((await wishlist.savedListings(shop)).items).toEqual([]);
    expect(
      (await db.cartItem.findUniqueOrThrow({ where: { id: itemId } })).quantity,
    ).toBe(5);
    await wishlist.moveToWishlist(shop, itemId);
    expect(await db.cartItem.findUnique({ where: { id: itemId } })).toBeNull();
    const item = (await wishlist.savedListings(shop)).items[0];
    await wishlist.setWishlist(shop, item.id, "remove");
    await cart.removeCartLines(shop, { storeId: second });
    expect((await cart.validateCart(shop)).count).toBe(0);
  });
  it.skipIf(process.env.TEST_LOCAL_STORAGE !== "1")(
    "round-trips real files via the local object provider with owner scopes",
    async () => {
      const { uploadTradeImage, manageTradeImage, readTradeImage } =
        await import("@/modules/storage/service");
      const bytes = await sharp({
        create: { width: 64, height: 64, channels: 3, background: "#15803d" },
      })
        .png()
        .toBuffer();
      const file = new File([Uint8Array.from(bytes)], "test.png", {
        type: "image/png",
      });
      await uploadTradeImage(seller, "store-cover", near, file, "Near store");
      let store = await db.store.findUniqueOrThrow({ where: { id: near } });
      const previous = store.coverImageUrl!.split("/").at(-1)!;
      const image = await readTradeImage(shop, previous);
      expect(
        (await sharp(Buffer.from(await image.arrayBuffer())).metadata()).format,
      ).toBe("webp");
      await expect(readTradeImage(other, previous)).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
      await uploadTradeImage(seller, "store-cover", near, file, "Replacement");
      store = await db.store.findUniqueOrThrow({ where: { id: near } });
      await expect(readTradeImage(seller, previous)).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
      await manageTradeImage(
        seller,
        store.coverImageUrl!.split("/").at(-1)!,
        "remove",
      );
      expect(
        (await db.store.findUniqueOrThrow({ where: { id: near } }))
          .coverImageUrl,
      ).toBeNull();
      const { submitRequest } =
        await import("@/modules/product-requests/service");
      const request = await submitRequest(seller, {
        storeId: near,
        productName: "Private request",
        packagingDetails: "One package",
      });
      await uploadTradeImage(
        seller,
        "product-request",
        request.id,
        file,
        "Private",
      );
      const row = await db.productRequest.findUniqueOrThrow({
        where: { id: request.id },
      });
      const privateId = row.imageUrl!.split("/").at(-1)!;
      await expect(readTradeImage(shop, privateId)).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
      expect((await readTradeImage(admin, privateId)).status).toBe(200);
      await manageTradeImage(seller, privateId, "remove");
    },
  );
});
