import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import type { Actor } from "@/modules/users/repository";
import {
  storeInput,
  productInput,
  listingInput,
  csvHeader,
} from "./trade-fixtures";

const testUrl = process.env.TEST_DATABASE_URL;
describe.skipIf(!testUrl)("Phase 2 PostgreSQL and PostGIS integration", () => {
  const suffix = randomUUID().slice(0, 8).toUpperCase();
  const code = (value: string) => `T-${suffix}-${value}`;
  let db: (typeof import("@/lib/db"))["db"];
  let stores: typeof import("@/modules/stores/service");
  let products: typeof import("@/modules/catalog/service");
  let pricing: typeof import("@/modules/delivery-pricing/service");
  let listings: typeof import("@/modules/store-products/service");
  let inventory: typeof import("@/modules/inventory/service");
  let importer: typeof import("@/modules/store-products/import");
  let requests: typeof import("@/modules/product-requests/service");
  let geo: typeof import("@/modules/geo/repository");
  let admin: Actor, seller: Actor, other: Actor, shop: Actor;
  let storeId: string, otherStoreId: string, categoryId: string;
  let baseline: string;
  let firstId: string,
    secondId: string,
    firstListing: string,
    secondListing: string;
  beforeAll(async () => {
    const url = new URL(testUrl!);
    if (
      url.pathname !== "/gramsupply_test" ||
      !["localhost", "127.0.0.1", "[::1]"].includes(url.hostname) ||
      testUrl === process.env.DATABASE_URL ||
      testUrl === process.env.DIRECT_URL
    )
      throw new Error("Use the isolated loopback gramsupply_test database.");
    process.env.DATABASE_URL = testUrl;
    ({ db } = await import("@/lib/db"));
    const [identity] = await db.$queryRaw<
      { database: string }[]
    >`SELECT current_database() AS database`;
    expect(identity.database).toBe("gramsupply_test");
    stores = await import("@/modules/stores/service");
    products = await import("@/modules/catalog/service");
    pricing = await import("@/modules/delivery-pricing/service");
    listings = await import("@/modules/store-products/service");
    inventory = await import("@/modules/inventory/service");
    importer = await import("@/modules/store-products/import");
    requests = await import("@/modules/product-requests/service");
    geo = await import("@/modules/geo/repository");
    baseline = (await pricing.getDefaultProductDeliveryCost()).toFixed(2);
    const actor = (role: Actor["role"], label: string) =>
      db.user.create({
        data: {
          role,
          name: label,
          email: `${suffix}-${label}@example.test`,
          passwordHash: "test-user-no-login",
          status: role === "WHOLESALER" ? "PENDING_VERIFICATION" : "ACTIVE",
          ...(role === "WHOLESALER"
            ? {
                wholesaler: {
                  create: { businessName: label, onboardingCompleted: true },
                },
              }
            : {}),
        },
        select: { id: true, role: true },
      });
    [admin, seller, other, shop] = await Promise.all([
      actor("ADMIN", "admin"),
      actor("WHOLESALER", "seller"),
      actor("WHOLESALER", "other"),
      actor("SHOPKEEPER", "shop"),
    ]);
  });
  afterAll(async () => {
    if (
      admin &&
      baseline &&
      (await pricing.getDefaultProductDeliveryCost()).toFixed(2) !== baseline
    )
      await pricing.updateDefaultDeliveryCost(admin, baseline);
    await db?.$disconnect();
  });
  it("supports multiple stores, guards nested ownership, and discovers only active approved stores", async () => {
    await expect(stores.saveStore(shop, storeInput())).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    storeId = (await stores.saveStore(seller, storeInput(code("NEAR")))).id;
    const far = (
      await stores.saveStore(seller, storeInput(code("FAR"), 27.1, 75.2))
    ).id;
    otherStoreId = (
      await stores.saveStore(other, storeInput(code("OTHER"), 26.46, 74.65))
    ).id;
    await expect(
      stores.saveStore(other, storeInput(), storeId),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      stores.reviewStore(admin, storeId, { operation: "APPROVE" }),
    ).rejects.toThrow(/wholesaler/);
    await stores.verifyWholesaler(admin, seller.id);
    const around = () =>
      geo.nearbyStores({
        latitude: 26.4499,
        longitude: 74.6399,
        radiusKm: 8,
        limit: 100,
      });
    expect((await around()).map((store) => store.id)).not.toContain(storeId);
    await stores.reviewStore(admin, storeId, { operation: "APPROVE" });
    await stores.reviewStore(admin, far, { operation: "APPROVE" });
    const near = await around();
    expect(near.find((store) => store.id === storeId)?.distanceKm).toBeCloseTo(
      0,
      5,
    );
    expect(near.map((store) => store.id)).not.toContain(far);
    expect(near.map((store) => store.id)).not.toContain(otherStoreId);
    await stores.reviewStore(admin, storeId, { operation: "SUSPEND" });
    expect((await around()).map((store) => store.id)).not.toContain(storeId);
    await stores.reviewStore(admin, storeId, { operation: "REACTIVATE" });
    await stores.saveStore(
      seller,
      storeInput(code("NEAR"), 26.46, 74.65),
      storeId,
    );
    expect((await around()).map((store) => store.id)).not.toContain(storeId);
    await stores.reviewStore(admin, storeId, { operation: "APPROVE" });
    expect(
      (await around()).find((store) => store.id === storeId)?.distanceKm,
    ).toBeCloseTo(1.51, 0);
  });
  it("prevents category cycles and duplicate package identities, and limits catalog writes to admins", async () => {
    const category = {
      name: code("CAT"),
      slug: code("CAT").toLowerCase(),
      displayOrder: 0,
      isActive: true,
    };
    categoryId = (await products.saveCategory(admin, category)).id;
    const child = await products.saveCategory(admin, {
      ...category,
      name: code("CHILD"),
      slug: code("CHILD").toLowerCase(),
      parentId: categoryId,
    });
    await expect(
      products.saveCategory(
        admin,
        { ...category, parentId: child.id },
        categoryId,
      ),
    ).rejects.toThrow(/ancestor/);
    await products.saveBrand(admin, {
      name: code("BRAND"),
      slug: code("BRAND").toLowerCase(),
      isActive: true,
    });
    await expect(
      products.saveBrand(admin, {
        name: code("BRAND").toLowerCase(),
        slug: code("OTHER-BRAND").toLowerCase(),
        isActive: true,
      }),
    ).rejects.toMatchObject({ code: "P2002" });
    const first = productInput(categoryId, code("FIRST"));
    await expect(products.saveProduct(seller, first)).rejects.toMatchObject({
      code: "FORBIDDEN",
    });
    firstId = (await products.saveProduct(admin, first)).id;
    await expect(
      products.saveProduct(admin, {
        ...first,
        sku: code("DUP"),
        slug: code("DUP").toLowerCase(),
      }),
    ).rejects.toThrow(/equivalent package/);
    secondId = (
      await products.saveProduct(admin, {
        ...first,
        sku: code("PACK12"),
        slug: code("PACK12").toLowerCase(),
        packagingType: "PACK",
        unitsPerPackage: 12,
      })
    ).id;
    const inactive = await products.saveProduct(admin, {
      ...productInput(categoryId, code("INACTIVE")),
      isActive: false,
    });
    await expect(
      listings.createListing(seller, storeId, listingInput(inactive.id)),
    ).rejects.toThrow(/unavailable/);
  });
  it("resolves explicit zero, propagates costs selectively, and creates movements atomically", async () => {
    await pricing.updateProductDeliveryCost(admin, firstId, "0");
    firstListing = (
      await listings.createListing(seller, storeId, listingInput(firstId))
    ).id;
    secondListing = (
      await listings.createListing(seller, storeId, listingInput(secondId))
    ).id;
    const cost = async (id: string) =>
      (
        await db.storeProduct.findUniqueOrThrow({ where: { id } })
      ).deliveryCost.toFixed(2);
    expect(await cost(firstListing)).toBe("0.00");
    expect(await cost(secondListing)).toBe(baseline);
    await expect(
      pricing.updateProductDeliveryCost(seller, firstId, "2"),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(
      pricing.updateProductDeliveryCost(admin, firstId, "-2"),
    ).rejects.toThrow();
    await expect(
      listings.createListing(seller, storeId, listingInput(firstId)),
    ).rejects.toMatchObject({ code: "P2002" });
    expect(
      await db.inventoryMovement.count({
        where: { storeProductId: firstListing, movementType: "INITIAL_STOCK" },
      }),
    ).toBe(1);
    await pricing.updateProductDeliveryCost(admin, firstId, "15.25");
    await pricing.updateDefaultDeliveryCost(admin, "23.50");
    expect(await cost(firstListing)).toBe("15.25");
    expect(await cost(secondListing)).toBe("23.50");
    await pricing.updateProductDeliveryCost(admin, firstId, null);
    expect(await cost(firstListing)).toBe("23.50");
    await pricing.updateDefaultDeliveryCost(admin, baseline);
    const { productId, initialStock, ...fields } = listingInput(firstId);
    expect(productId).toBe(firstId);
    expect(initialStock).toBe(15);
    await listings.editStoreListing(seller, storeId, firstListing, {
      ...fields,
      sellingPrice: "451.25",
      reason: "Price test",
    });
    expect(
      (
        await db.productPriceHistory.findFirstOrThrow({
          where: { storeProductId: firstListing },
        })
      ).newPrice.toFixed(2),
    ).toBe("451.25");
  });
  it("serializes stock changes, protects reserved stock, and notifies only on crossings", async () => {
    const add = { operation: "STOCK_IN", quantity: 2 };
    await expect(
      inventory.changeStock(other, storeId, firstListing, add),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await expect(
      inventory.changeStock(other, otherStoreId, firstListing, add),
    ).rejects.toMatchObject({ code: "NOT_FOUND" });
    await Promise.all(
      Array.from({ length: 4 }, () =>
        inventory.changeStock(seller, storeId, firstListing, add),
      ),
    );
    expect(
      (await db.storeProduct.findUniqueOrThrow({ where: { id: firstListing } }))
        .availableStock,
    ).toBe(23);
    await db.storeProduct.update({
      where: { id: firstListing },
      data: { reservedStock: 2 },
    });
    await expect(
      inventory.changeStock(seller, storeId, firstListing, {
        operation: "STOCK_OUT",
        quantity: 22,
        reason: "Damage",
      }),
    ).rejects.toThrow(/reserved/);
    await inventory.changeStock(seller, storeId, firstListing, {
      operation: "DAMAGED",
      quantity: 17,
      reason: "Damage",
    });
    await inventory.changeStock(seller, storeId, firstListing, {
      operation: "EXPIRED",
      quantity: 1,
      reason: "Expired",
    });
    await inventory.changeStock(seller, storeId, firstListing, {
      operation: "ADJUSTMENT",
      quantity: 2,
      reason: "Recount",
    });
    const result = await db.storeProduct.findUniqueOrThrow({
      where: { id: firstListing },
    });
    expect(result).toMatchObject({ sellableStock: 0, status: "OUT_OF_STOCK" });
    const alerts = await db.notification.findMany({
      where: { userId: seller.id, resourceId: firstListing },
      select: { type: true },
    });
    expect(alerts.map((row) => row.type).sort()).toEqual([
      "LOW_STOCK",
      "OUT_OF_STOCK",
    ]);
    const { reconcileInventory } =
      await import("@/modules/inventory/reconciliation");
    expect(await reconcileInventory()).toContainEqual({
      id: firstListing,
      reservedStock: 2,
      reservationTotal: "0",
    });
    await db.storeProduct.update({
      where: { id: firstListing },
      data: { reservedStock: 0, status: "ACTIVE" },
    });
  });
  it("rolls back stock when the movement insert fails and protects persisted history", async () => {
    await db.$executeRaw`CREATE OR REPLACE FUNCTION public.gramsupply_test_reject_movement() RETURNS trigger LANGUAGE plpgsql AS $$
      BEGIN IF NEW.reason='phase2 test: reject movement' THEN RAISE EXCEPTION 'test insert failure'; END IF; RETURN NEW; END $$`;
    await db.$executeRaw`CREATE TRIGGER gramsupply_test_reject_movement BEFORE INSERT ON "InventoryMovement" FOR EACH ROW EXECUTE FUNCTION public.gramsupply_test_reject_movement()`;
    try {
      const before = await db.storeProduct.findUniqueOrThrow({
        where: { id: secondListing },
      });
      await expect(
        inventory.changeStock(seller, storeId, secondListing, {
          operation: "STOCK_IN",
          quantity: 1,
          reason: "phase2 test: reject movement",
        }),
      ).rejects.toThrow();
      expect(
        (
          await db.storeProduct.findUniqueOrThrow({
            where: { id: secondListing },
          })
        ).availableStock,
      ).toBe(before.availableStock);
      await expect(
        db.inventoryMovement.updateMany({
          where: { storeProductId: secondListing },
          data: { reason: "replace" },
        }),
      ).rejects.toThrow();
    } finally {
      await db.$executeRaw`DROP TRIGGER gramsupply_test_reject_movement ON "InventoryMovement"`;
      await db.$executeRaw`DROP FUNCTION public.gramsupply_test_reject_movement()`;
    }
  });
  it("imports valid CSV rows once and returns unknown, malformed and duplicate rows", async () => {
    const sku = code("CSV");
    const item = await products.saveProduct(
      admin,
      productInput(categoryId, sku),
    );
    await pricing.updateProductDeliveryCost(admin, item.id, "12.25");
    const csv = [
      csvHeader,
      `${sku},450,10,1,2,VALID`,
      `${sku},450,9,1,2,DUP`,
      "UNKNOWN,400,10,1,2,OTHER",
      "MISSING,10",
    ].join("\n");
    const preview = await importer.previewImport(seller, storeId, csv);
    expect(
      preview.map((row) => ("error" in row ? row.error : row.charge)),
    ).toEqual([
      "12.25",
      expect.stringMatching(/already listed/),
      expect.stringMatching(/Unknown/),
      expect.stringMatching(/columns/),
    ]);
    const result = await importer.confirmImport(seller, storeId, csv);
    expect(result.imported).toBe(1);
    expect(result.rejected).toHaveLength(3);
    expect((await importer.confirmImport(seller, storeId, csv)).imported).toBe(
      0,
    );
    const listing = await db.storeProduct.findUniqueOrThrow({
      where: { storeId_productId: { storeId, productId: item.id } },
      include: { movements: true },
    });
    expect(listing.deliveryCost.toFixed(2)).toBe("12.25");
    expect(listing.movements).toHaveLength(1);
  });
  it("reviews product requests once and leaves listing price and stock to the wholesaler", async () => {
    const item = await requests.submitRequest(seller, {
      storeId,
      productName: code("ASK"),
      packagingDetails: "Carton of 120",
    });
    await expect(
      requests.reviewRequest(seller, item.id, {
        operation: "LINK",
        sku: code("FIRST"),
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN" });
    await requests.reviewRequest(admin, item.id, {
      operation: "LINK",
      sku: code("FIRST"),
    });
    expect(
      await db.productRequest.findUnique({ where: { id: item.id } }),
    ).toMatchObject({ status: "APPROVED", approvedProductId: firstId });
    const next = await requests.submitRequest(seller, {
      storeId,
      productName: code("NEW"),
      packagingDetails: "Carton of 120",
    });
    const payload = {
      operation: "CREATE",
      product: productInput(categoryId, code("NEW")),
    };
    const result = await requests.reviewRequest(admin, next.id, payload);
    await expect(
      requests.reviewRequest(admin, next.id, payload),
    ).rejects.toThrow(/already been reviewed/);
    expect(await db.masterProduct.count({ where: { sku: code("NEW") } })).toBe(
      1,
    );
    expect(
      await db.storeProduct.count({
        where: { productId: result.approvedProductId },
      }),
    ).toBe(0);
    const rejected = await requests.submitRequest(seller, {
      storeId,
      productName: code("REJ"),
      packagingDetails: "Carton",
    });
    await requests.reviewRequest(admin, rejected.id, {
      operation: "REJECT",
      remarks: "Please specify the package size.",
    });
    expect(
      await db.productRequest.findUnique({ where: { id: rejected.id } }),
    ).toMatchObject({ status: "REJECTED" });
  });
  it("exposes only eligible listings to the future marketplace repository", async () => {
    const { marketplaceListings } =
      await import("@/modules/store-products/repository");
    const product = await products.saveProduct(
      admin,
      productInput(categoryId, code("MARKET")),
    );
    const item = await listings.createListing(seller, storeId, {
      ...listingInput(product.id, 2),
      minimumOrderQuantity: 3,
    });
    const available = async () =>
      (await marketplaceListings(storeId, { q: product.sku })).items.map(
        (row) => row.id,
      );
    expect(await available()).toEqual([]);
    await inventory.changeStock(seller, storeId, item.id, {
      operation: "STOCK_IN",
      quantity: 1,
    });
    expect(await available()).toEqual([item.id]);
    await stores.reviewStore(admin, storeId, { operation: "SUSPEND" });
    try {
      expect(await available()).toEqual([]);
    } finally {
      await stores.reviewStore(admin, storeId, { operation: "REACTIVATE" });
    }
    await products.saveProduct(
      admin,
      { ...productInput(categoryId, code("MARKET")), isActive: false },
      product.id,
    );
    expect(await available()).toEqual([]);
  });

  it("uploads, replaces, serves, and removes scoped assets using the storage HTTP contract", async () => {
    const storage = await import("@/modules/storage/service");
    const bytes = await sharp({
      create: { width: 32, height: 32, channels: 3, background: "green" },
    })
      .png()
      .toBuffer();
    const file = new File([Uint8Array.from(bytes)], "logo.png");
    const calls: { method: string; url: string }[] = [];
    vi.stubEnv("STORAGE_PROVIDER", "supabase");
    vi.stubEnv("SUPABASE_URL", "https://storage.example.test");
    vi.stubEnv("SUPABASE_SERVICE_ROLE_KEY", "isolated-test-storage-key");
    vi.stubEnv("SUPABASE_TRADE_BUCKET", "private-trade");
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, options: RequestInit) => {
        calls.push({ method: options.method ?? "GET", url });
        const headers = new Headers(options.headers);
        expect(headers.get("authorization")).toBe(
          "Bearer isolated-test-storage-key",
        );
        if (options.method === "POST") {
          expect(headers.get("content-type")).toBe("image/webp");
          expect(options.body).toBeInstanceOf(Blob);
        }
        return new Response(new Uint8Array([1, 2, 3]), { status: 200 });
      }),
    );
    try {
      await storage.uploadTradeImage(
        seller,
        "store-logo",
        storeId,
        file,
        "Wholesaler logo",
      );
      let current = await db.store.findUniqueOrThrow({
        where: { id: storeId },
      });
      const first = current.logoUrl!.split("/").at(-1)!;
      expect(calls[0].url).toMatch(
        new RegExp(`/object/private-trade/store-logo/${storeId}/`),
      );
      await expect(storage.readTradeImage(other, first)).rejects.toMatchObject({
        code: "NOT_FOUND",
      });
      expect((await storage.readTradeImage(seller, first)).status).toBe(200);
      await storage.uploadTradeImage(seller, "store-logo", storeId, file, null);
      current = await db.store.findUniqueOrThrow({ where: { id: storeId } });
      const second = current.logoUrl!.split("/").at(-1)!;
      expect(second).not.toBe(first);
      expect(
        calls.some(
          (call) =>
            call.method === "DELETE" && call.url.endsWith(`${first}.webp`),
        ),
      ).toBe(true);
      await storage.manageTradeImage(seller, second, "remove");
      expect(
        (await db.store.findUniqueOrThrow({ where: { id: storeId } })).logoUrl,
      ).toBeNull();
      expect(calls.at(-1)?.method).toBe("DELETE");
    } finally {
      vi.unstubAllGlobals();
      vi.unstubAllEnvs();
    }
  });
});
