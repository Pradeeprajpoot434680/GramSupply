import { AdminPayments } from "@/components/checkout/pages";
export default async function Page({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  return (
    <AdminPayments section="checkouts" id={(await params).id} search={{}} />
  );
}
