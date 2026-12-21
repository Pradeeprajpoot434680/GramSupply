import { AdminAudit } from "@/components/seller/admin-pages";
import type { Query } from "@/lib/trade";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  return <AdminAudit query={await searchParams} />;
}
