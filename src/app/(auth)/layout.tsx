import Link from "next/link";
import { ArrowLeft, Check } from "lucide-react";
import { Brand } from "@/components/layout/brand";
import { MarketplaceVisual } from "@/components/layout/market-content";

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <>
      <header className="public-header">
        <div className="wrap header-inner">
          <Brand />
          <Link href="/" className="inline-link">
            <ArrowLeft size={17} /> Back to home
          </Link>
        </div>
      </header>
      <main id="main" className="wrap auth-grid">
        <section className="auth-form">{children}</section>
        <aside className="auth-side">
          <MarketplaceVisual />
          <h2>Wholesale for local businesses</h2>
          <ul className="benefits">
            <li>
              <Check size={18} />
              Create a profile for your role
            </li>
            <li>
              <Check size={18} />
              Set up your contact and business details
            </li>
          </ul>
        </aside>
      </main>
    </>
  );
}
