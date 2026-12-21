import { OrdersPage } from "@/components/checkout/pages";
import { SellerStorePages } from "@/components/seller/seller-pages";
import type { Query } from "@/lib/trade";
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ parts?: string[] }>;
  searchParams: Promise<Query>;
}) {
  const { parts = [] } = await params;
  if (parts.length === 2 && parts[1] === "orders")
    return (
      <OrdersPage
        role="WHOLESALER"
        storeId={parts[0]}
        searchParams={searchParams}
      />
    );
  return <SellerStorePages parts={parts} query={await searchParams} />;
}
