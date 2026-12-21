import { OrderDetails } from "@/components/checkout/pages";
export default function Page(props: { params: Promise<{ orderId: string }> }) {
  return <OrderDetails role="SHOPKEEPER" {...props} />;
}
