import { rateLimit } from "@/lib/rate-limit";
import { requireRole } from "@/lib/authorization";
import { privateRead } from "@/lib/private-api";
import { idSchema, missing, queryValue } from "@/lib/trade";
import { marketplaceLocation } from "@/modules/marketplace/location";
import {
  marketCategories,
  marketProducts,
  marketStores,
} from "@/modules/marketplace/repository";
import {
  alternativeOffers,
  marketProduct,
  marketStore,
  marketSuggestions,
} from "@/modules/marketplace/service";

export async function GET(
  request: Request,
  { params }: { params: Promise<{ parts: string[] }> },
) {
  return privateRead(async () => {
    const actor = await requireRole("SHOPKEEPER");
    const parts = (await params).parts;
    const [area, id, section] = parts;
    if (area === "search") await rateLimit("market.search", actor.id, 180, 60);
    const query = Object.fromEntries(new URL(request.url).searchParams);
    if (area === "search" && id === "suggestions" && parts.length === 2)
      return marketSuggestions(actor.id, queryValue(query, "q"));
    if (area === "categories" && parts.length === 1) return marketCategories();
    const location = await marketplaceLocation(actor.id);
    if (area === "location" && parts.length === 1) return location;
    if (area === "stores") {
      if (parts.length === 1) return marketStores(location.point, query);
      const store =
        (await marketStore(location.point, id)) ?? missing("Eligible store");
      if (parts.length === 2) return store;
      if (section === "products" && parts.length === 3)
        return marketProducts(location.point, query, { storeId: store.id });
    }
    if (area === "products" || area === "search") {
      if (parts.length === 1) return marketProducts(location.point, query);
      if (area === "products" && parts.length === 2)
        return (
          (await marketProduct(location.point, idSchema.parse(id))) ??
          missing("Eligible listing")
        );
      if (
        area === "products" &&
        section === "alternatives" &&
        parts.length === 3
      )
        return alternativeOffers(location.point, id, query);
    }
    return missing("Endpoint");
  }, "marketplace");
}
