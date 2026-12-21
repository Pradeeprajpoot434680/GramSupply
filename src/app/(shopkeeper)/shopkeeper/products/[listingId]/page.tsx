import { MarketplaceProduct } from "@/components/marketplace/pages";
export default async function Page({
  params,
}: {
  params: Promise<{ listingId: string }>;
}) {
  return <MarketplaceProduct id={(await params).listingId} />;
}
