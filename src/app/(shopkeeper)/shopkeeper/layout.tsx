import { MarketplaceShell } from "@/components/marketplace/shell";
export default function Layout({ children }: { children: React.ReactNode }) {
  return <MarketplaceShell>{children}</MarketplaceShell>;
}
