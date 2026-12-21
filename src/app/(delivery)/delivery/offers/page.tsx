import type { Query } from "@/lib/trade";
import { OfferPage } from "@/components/delivery/pages";
export default function Page({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  return <OfferPage searchParams={searchParams} />;
}
