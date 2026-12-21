import { DashboardSection } from "@/components/layout/dashboard-pages";
import { DeliveryDetails } from "@/components/delivery/pages";
import { idSchema } from "@/lib/trade";
export default async function Page({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  const { section } = await params;
  if (idSchema.safeParse(section).success)
    return <DeliveryDetails role="DELIVERY_PERSON" id={section} />;
  return <DashboardSection role="DELIVERY_PERSON" section={section} />;
}
