import { MarketplaceProducts } from "@/components/marketplace/pages";
import type { Query } from "@/lib/trade";
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ categorySlug: string }>;
  searchParams: Promise<Query>;
}) {
  return (
    <MarketplaceProducts
      category={(await params).categorySlug}
      query={await searchParams}
    />
  );
}
