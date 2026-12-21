import { WishlistPage } from "@/components/marketplace/basket";
import type { Query } from "@/lib/trade";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  return <WishlistPage query={await searchParams} />;
}
