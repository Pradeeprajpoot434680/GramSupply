import type { Query } from "@/lib/trade";
import { OrdersPage } from "@/components/checkout/pages";
export default function Page(props: { searchParams: Promise<Query> }) {
  return <OrdersPage role="WHOLESALER" {...props} />;
}
