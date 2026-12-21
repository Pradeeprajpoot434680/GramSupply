import { MarketplaceProducts } from "@/components/marketplace/pages";
import type { Query } from "@/lib/trade";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  return <MarketplaceProducts query={await searchParams} search />;
}
