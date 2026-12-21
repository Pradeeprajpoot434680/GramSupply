import { AdminFinance } from "@/components/delivery/pages";
import type { Query } from "@/lib/trade";
export default async function Page({
  params,
  searchParams,
}: {
  params: Promise<{ section: string }>;
  searchParams: Promise<Query>;
}) {
  return (
    <AdminFinance
      section={(await params).section}
      searchParams={searchParams}
    />
  );
}
