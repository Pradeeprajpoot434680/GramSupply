import { SellerRequestPages } from "@/components/seller/seller-pages";
import type { Query } from "@/lib/trade";
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ parts?: string[] }>;
  searchParams: Promise<Query>;
}) {
  return (
    <SellerRequestPages
      parts={(await params).parts ?? []}
      query={await searchParams}
    />
  );
}
