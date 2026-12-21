import { MarketplaceStores } from "@/components/marketplace/pages";
import type { Query } from "@/lib/trade";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  return <MarketplaceStores query={await searchParams} />;
}
