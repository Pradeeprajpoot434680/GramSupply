import { AdminStorePages } from "@/components/seller/admin-pages";
import type { Query } from "@/lib/trade";
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ parts?: string[] }>;
  searchParams: Promise<Query>;
}) {
  return (
    <AdminStorePages
      parts={(await params).parts ?? []}
      query={await searchParams}
    />
  );
}
