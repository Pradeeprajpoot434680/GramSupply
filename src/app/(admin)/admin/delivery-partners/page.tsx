import type { Query } from "@/lib/trade";
import { PartnerPage } from "@/components/delivery/pages";
export default function Page({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  return <PartnerPage searchParams={searchParams} role="ADMIN" />;
}
