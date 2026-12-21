import { PartnerPage } from "@/components/delivery/pages";
export default async function Page({
  params,
}: {
  params: Promise<{ partnerId: string }>;
}) {
  return <PartnerPage role="ADMIN" id={(await params).partnerId} />;
}
