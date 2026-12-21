import type { Query } from "@/lib/trade";
import { PolicyPage } from "@/components/delivery/pages";
export default function Page({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  return <PolicyPage searchParams={searchParams} />;
}
