import { PartnerFinance } from "@/components/delivery/pages";
export default async function Page({
  params,
}: {
  params: Promise<{ settlementId: string }>;
}) {
  return (
    <PartnerFinance
      role="WHOLESALER"
      section="settlements"
      id={(await params).settlementId}
    />
  );
}
