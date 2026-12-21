import { MarketplaceStores } from "@/components/marketplace/pages";
import type { Query } from "@/lib/trade";
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ storeSlug: string }>;
  searchParams: Promise<Query>;
}) {
  return (
    <MarketplaceStores
      slug={(await params).storeSlug}
      query={await searchParams}
    />
  );
}
