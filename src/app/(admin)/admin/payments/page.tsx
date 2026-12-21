import { AdminPayments } from "@/components/checkout/pages";
import type { Query } from "@/lib/trade";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  return <AdminPayments section="payments" search={await searchParams} />;
}
