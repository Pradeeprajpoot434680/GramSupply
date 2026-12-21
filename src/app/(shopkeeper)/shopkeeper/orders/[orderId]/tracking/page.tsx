import { DeliveryDetails } from "@/components/delivery/pages";
export default async function Page({
  params,
}: {
  params: Promise<{ orderId: string }>;
}) {
  return (
    <DeliveryDetails role="SHOPKEEPER" byOrder id={(await params).orderId} />
  );
}
