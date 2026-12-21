import { DashboardSection } from "@/components/layout/dashboard-pages";
export default async function Page({
  params,
}: {
  params: Promise<{ section: string }>;
}) {
  return (
    <DashboardSection role="SHOPKEEPER" section={(await params).section} />
  );
}
