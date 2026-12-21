import { DeliveryDetails } from "@/components/delivery/pages";
export default async function Page({
  params,
}: {
  params: Promise<{ deliveryId: string }>;
}) {
  return <DeliveryDetails role="ADMIN" id={(await params).deliveryId} />;
}
