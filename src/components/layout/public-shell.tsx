import Link from "next/link";
import { Menu } from "lucide-react";
import { Brand } from "./brand";
import { Button } from "@/components/ui/button";
import { publicRoles, roles } from "@/modules/auth/roles";
import { site } from "@/config/site";

const links = [
  ["/", "Home"],
  ["/how-it-works", "How It Works"],
  ["/about", "About"],
];
export function PublicHeader() {
  return (
    <header className="public-header">
      <div className="wrap header-inner">
        <Brand />
        <nav className="desktop-nav" aria-label="Main">
          {links.map(([href, label]) => (
            <Link key={href} href={href}>
              {label}
            </Link>
          ))}
        </nav>
        <div className="desktop-nav">
          <Button asChild variant="quiet">
            <Link href="/login">Log in</Link>
          </Button>
          <Button asChild>
            <Link href="/register">Register</Link>
          </Button>
        </div>
        <details className="mobile-menu">
          <summary aria-label="Open navigation">
            <Menu />
          </summary>
          <nav aria-label="Mobile">
            {[...links, ["/login", "Log in"], ["/register", "Register"]].map(
              ([href, label]) => (
                <Link key={href} href={href}>
                  {label}
                </Link>
              ),
            )}
          </nav>
        </details>
      </div>
    </header>
  );
}
export function PublicFooter() {
  return (
    <footer className="site-footer">
      <div className="wrap footer-grid">
        <div>
          <Brand />
          <p>Wholesale for local shops.</p>
        </div>
        <nav aria-label="Company">
          {[
            ["about", "About"],
            ["contact", "Contact"],
            ["help", "Help"],
            ["faq", "FAQ"],
            ["privacy", "Privacy Policy"],
            ["terms", "Terms and Conditions"],
            ["cancellation-policy", "Cancellation"],
            ["refund-policy", "Refunds"],
            ["delivery-policy", "Delivery"],
            ["seller-policy", "Seller policy"],
          ].map(([href, label]) => (
            <Link key={href} href={`/${href}`}>
              {label}
            </Link>
          ))}
        </nav>
        <nav aria-label="Registration">
          {publicRoles.map((role) => (
            <Link key={role} href={`/register?role=${role}`}>
              {roles[role].title} registration
            </Link>
          ))}
        </nav>
        <small>
          © {new Date().getUTCFullYear()} {site.name}
        </small>
      </div>
    </footer>
  );
}
