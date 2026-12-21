import { AdminFinance } from "@/components/delivery/pages";
import type { Query } from "@/lib/trade";
export default function Page({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  return <AdminFinance searchParams={searchParams} />;
}
