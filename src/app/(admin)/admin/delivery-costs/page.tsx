import { AdminCosts } from "@/components/seller/admin-pages";
import type { Query } from "@/lib/trade";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  return <AdminCosts query={await searchParams} />;
}
