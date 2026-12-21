import Link from "next/link";
import { ArrowRight, Check, Store, Truck } from "lucide-react";
import {
  Categories,
  MarketplaceVisual,
  ShoppingSteps,
} from "@/components/layout/market-content";
import { buttonVariants } from "@/components/ui/button";

export default function Home() {
  return (
    <>
      <section className="hero">
        <div className="wrap hero-grid">
          <div>
            <p className="eyebrow">FOR LOCAL SHOPS AND WHOLESALERS</p>
            <h1>Wholesale shopping, closer to your shop.</h1>
            <p className="hero-copy">
              Discover nearby wholesalers, purchase products at wholesale prices
              and get them delivered directly to your shop.
            </p>
            <div className="actions">
              <Link
                className={buttonVariants()}
                href="/register?role=SHOPKEEPER"
              >
                Start Shopping <ArrowRight size={17} />
              </Link>
              <Link
                className={buttonVariants("outline")}
                href="/register?role=WHOLESALER"
              >
                Register Your Wholesale Store
              </Link>
            </div>
          </div>
          <MarketplaceVisual />
        </div>
      </section>
      <section className="wrap section">
        <h2>Stock the essentials</h2>
        <p className="section-note">
          Find common products for your next restock.
        </p>
        <Categories />
      </section>
      <section className="soft-section">
        <div className="wrap section">
          <h2>How shopping works</h2>
          <ShoppingSteps />
        </div>
      </section>
      <section className="wrap section partner-section">
        <div>
          <h2>Spend less time on restocking trips</h2>
          <ul className="benefits">
            {[
              "Save time travelling to wholesale markets.",
              "Discover wholesalers near your village.",
              "Restock when your shop needs it.",
              "Review clear prices before ordering.",
              "Receive orders at your shop.",
            ].map((benefit) => (
              <li key={benefit}>
                <Check size={18} aria-hidden="true" />
                {benefit}
              </li>
            ))}
          </ul>
        </div>
        <div className="partner-grid">
          <article className="panel">
            <Store className="green" />
            <h3>For wholesalers</h3>
            <p>
              Reach more retail shops in your area and prepare to manage orders
              digitally.
            </p>
            <Link href="/register?role=WHOLESALER">
              Create a wholesaler account <ArrowRight size={16} />
            </Link>
          </article>
          <article className="panel">
            <Truck className="green" />
            <h3>For delivery partners</h3>
            <p>
              Set up your vehicle profile for future local wholesale deliveries.
            </p>
            <Link href="/register?role=DELIVERY_PERSON">
              Register as a delivery partner <ArrowRight size={16} />
            </Link>
          </article>
        </div>
      </section>
    </>
  );
}
