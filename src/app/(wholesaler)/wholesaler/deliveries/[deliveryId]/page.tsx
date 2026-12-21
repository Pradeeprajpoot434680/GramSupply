import { DeliveryDetails } from "@/components/delivery/pages";
export default async function Page({
  params,
}: {
  params: Promise<{ deliveryId: string }>;
}) {
  return <DeliveryDetails role="WHOLESALER" id={(await params).deliveryId} />;
}
