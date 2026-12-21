import type { Query } from "@/lib/trade";
import { DeliveryList } from "@/components/delivery/pages";
export default function Page({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  return (
    <DeliveryList
      searchParams={searchParams}
      role="DELIVERY_PERSON"
      mode="history"
    />
  );
}
