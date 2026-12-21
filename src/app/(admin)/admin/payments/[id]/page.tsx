import { AdminPayments } from "@/components/checkout/pages";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <AdminPayments section="payments" id={(await params).id} search={{}} />
  );
}
