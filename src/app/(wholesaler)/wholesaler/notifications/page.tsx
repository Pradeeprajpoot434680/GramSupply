import { SellerNotifications } from "@/components/seller/overview";
import type { Query } from "@/lib/trade";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  return <SellerNotifications query={await searchParams} />;
}
