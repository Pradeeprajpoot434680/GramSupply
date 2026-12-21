import { requireAnyRole, requireRole } from "@/lib/authorization";
import { db } from "@/lib/db";
import { safeError } from "@/lib/errors";
import {
  idSchema,
  missing,
  pageQuery,
  pagination,
  type Query,
} from "@/lib/trade";
import {
  adminStore,
  listStores,
  ownedStore,
} from "@/modules/stores/repository";
import {
  activeCategoryIds,
  catalog,
  productRelations,
} from "@/modules/catalog/repository";
import {
  listListings,
  storeListing,
} from "@/modules/store-products/repository";
import { inventoryHistory } from "@/modules/inventory/repository";
import { productRequests } from "@/modules/product-requests/service";
import { getDefaultProductDeliveryCost } from "@/modules/delivery-pricing/service";

const headers = { "Cache-Control": "private, no-store", Vary: "Cookie, Authorization" };

async function read(parts: string[], query: Query) {
  const [area, id, section, item, history] = parts;
  if (area === "admin") {
    await requireRole("ADMIN");
    if (id === "stores" && !section) return listStores(query);
    if (id === "stores" && section && !item) return adminStore(section);
    if (id === "product-requests" && !section) return productRequests(query);
    if (id === "delivery-costs" && !section) {
      const [result, fallback] = await Promise.all([
        catalog(query, true),
        getDefaultProductDeliveryCost(),
      ]);
      return {
        ...result,
        items: result.items.map((product) => ({
          ...product,
          effectiveCost: (product.deliveryCost?.cost ?? fallback).toFixed(2),
          source: product.deliveryCost ? "CUSTOM" : "DEFAULT",
        })),
      };
    }
    if (id === "settings" && section === "default-delivery-cost" && !item)
      return { cost: (await getDefaultProductDeliveryCost()).toFixed(2) };
    return missing("Endpoint");
  }
  if (area === "catalog") {
    const actor = await requireAnyRole(["ADMIN", "WHOLESALER"]);
    const admin = actor.role === "ADMIN";
    if (id === "products" && !section) return catalog(query, admin);
    if (id === "products" && section && !item) {
      const product = await db.masterProduct.findFirst({
        where: {
          id: idSchema.parse(section),
          ...(admin
            ? {}
            : {
                isActive: true,
                categoryId: { in: await activeCategoryIds() },
                OR: [{ brandId: null }, { brand: { isActive: true } }],
              }),
        },
        include: productRelations,
      });
      return product ?? missing("Product");
    }
    if ((id === "categories" || id === "brands") && !section) {
      const { page, pageSize, skip, q } = pageQuery(query);
      const match = q
        ? { name: { contains: q, mode: "insensitive" as const } }
        : {};
      if (id === "categories") {
        const where = {
          ...match,
          ...(admin ? {} : { id: { in: await activeCategoryIds() } }),
        };
        const [items, total] = await Promise.all([
          db.category.findMany({
            where,
            skip,
            take: pageSize,
            orderBy: [{ name: "asc" }, { id: "asc" }],
          }),
          db.category.count({ where }),
        ]);
        return { items, pagination: pagination(page, pageSize, total) };
      }
      const where = { ...match, ...(admin ? {} : { isActive: true }) };
      const [items, total] = await Promise.all([
        db.brand.findMany({
          where,
          skip,
          take: pageSize,
          orderBy: [{ name: "asc" }, { id: "asc" }],
        }),
        db.brand.count({ where }),
      ]);
      return { items, pagination: pagination(page, pageSize, total) };
    }
    return missing("Endpoint");
  }
  const actor = await requireRole("WHOLESALER");
  if (area === "product-requests" && id === "mine" && !section)
    return productRequests(query, actor.id);
  if (area === "stores" && id && parts.length <= 5) {
    if (id === "mine" && !section) return listStores(query, actor.id);
    const store = await ownedStore(actor.id, id);
    if (!section) return store;
    if ((section === "products" || section === "inventory") && !item)
      return listListings(actor.id, store.id, query);
    if (section === "products" && item && !history)
      return storeListing(store.id, item);
    if (section === "inventory" && item && history === "history")
      return inventoryHistory(actor.id, store.id, query, item);
  }
  return missing("Endpoint");
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ parts: string[] }> },
) {
  try {
    const query = Object.fromEntries(new URL(request.url).searchParams);
    const data = await read((await params).parts, query);
    return Response.json({ success: true, data }, { headers });
  } catch (error) {
    const details = safeError(error);
    const status =
      details.code === "UNAUTHENTICATED"
        ? 401
        : details.code === "FORBIDDEN"
          ? 403
          : details.code === "NOT_FOUND"
            ? 404
            : details.code === "VALIDATION_ERROR"
              ? 400
              : 500;
    return Response.json(
      { success: false, error: details },
      { status, headers },
    );
  }
}
