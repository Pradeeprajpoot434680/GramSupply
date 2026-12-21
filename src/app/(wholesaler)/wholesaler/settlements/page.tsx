import type { Query } from "@/lib/trade";
import { PartnerFinance } from "@/components/delivery/pages";
export default function Page({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  return (
    <PartnerFinance
      searchParams={searchParams}
      role="WHOLESALER"
      section="settlements"
    />
  );
}
