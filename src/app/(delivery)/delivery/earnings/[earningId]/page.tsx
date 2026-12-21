import { PartnerFinance } from "@/components/delivery/pages";
export default async function Page({
  params,
}: {
  params: Promise<{ earningId: string }>;
}) {
  return (
    <PartnerFinance
      role="DELIVERY_PERSON"
      section="earnings"
      id={(await params).earningId}
    />
  );
}
