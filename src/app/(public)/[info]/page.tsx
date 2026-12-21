import { notFound } from "next/navigation";
import Link from "next/link";
import { site } from "@/config/site";
import { ShoppingSteps } from "@/components/layout/market-content";

const pages = [
  "about",
  "how-it-works",
  "contact",
  "help",
  "faq",
  "privacy",
  "terms",
  "cancellation-policy",
  "refund-policy",
  "delivery-policy",
  "seller-policy",
  "offline",
] as const;
type InfoPage = (typeof pages)[number];
export function generateStaticParams() {
  return pages.map((info) => ({ info }));
}

export default async function Information({
  params,
}: {
  params: Promise<{ info: string }>;
}) {
  const { info } = await params;
  if (!pages.includes(info as InfoPage)) notFound();
  const rawContact = process.env.SUPPORT_EMAIL?.trim();
  const contact =
    rawContact && /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/.test(rawContact)
      ? rawContact
      : undefined;
  const content = {
    about: {
      title: `About ${site.name}`,
      body: (
        <>
          <p>
            Many village shopkeepers travel to nearby towns to restock or wait
            for a salesperson to visit. {site.name} is building a local
            wholesale marketplace for these shops, wholesalers and delivery
            partners.
          </p>
          <p>
            Wholesalers can register stores, list catalog products and manage
            inventory. Shopkeepers can browse nearby stores, place wholesale
            orders, and follow delivery progress.
          </p>
        </>
      ),
    },
    "how-it-works": {
      title: "How it works",
      body: (
        <>
          <p>
            Create an account and complete your profile. Follow these four steps
            to order wholesale supplies.
          </p>
          <ShoppingSteps />
        </>
      ),
    },
    contact: {
      title: "Contact",
      body: (
        <p>
          Sign in and open Support to ask about orders, payments, deliveries or
          your account. For access to the local pilot, contact the coordinator
          who invited you.
        </p>
      ),
    },
    help: {
      title: "Help centre",
      body: (
        <>
          <p>
            Sign in and open Support from your marketplace dashboard to ask
            about an order, account, delivery or payment. Keep personal
            documents out of general support conversations.
          </p>
          <p>
            <Link href="/faq">Frequently asked questions</Link> ·{" "}
            <Link href="/contact">Contact</Link>
          </p>
        </>
      ),
    },
    faq: {
      title: "Frequently asked questions",
      body: (
        <dl className="space-y-3">
          <dt className="font-semibold">How do I find wholesalers?</dt>
          <dd>
            Choose a saved delivery pin and search radius. GramSupply shows
            eligible stores near that location.
          </dd>
          <dt className="font-semibold">How is delivery priced?</dt>
          <dd>
            Checkout adds the delivery charge for each purchased package and
            shows the total before you place an order.
          </dd>
          <dt className="font-semibold">Can I cancel or ask for help?</dt>
          <dd>
            Check the available actions on your order, or open Support from your
            dashboard.
          </dd>
        </dl>
      ),
    },
    "cancellation-policy": {
      title: "Cancellation policy",
      body: (
        <>
          <p>Draft for owner review.</p>
          <p>
            Shopkeepers can cancel eligible placed or accepted orders. Later
            pre-pickup requests go to an administrator. After pickup, the
            delivery team handles failed shipments through the return workflow.
          </p>
        </>
      ),
    },
    "refund-policy": {
      title: "Refund policy",
      body: (
        <>
          <p>Draft for owner review.</p>
          <p>
            Eligible prepaid cancellations use the original store order amount,
            including its delivery charge. Processing is tracked separately and
            depends on confirmation from the payment provider.
          </p>
        </>
      ),
    },
    "delivery-policy": {
      title: "Delivery policy",
      body: (
        <>
          <p>Draft for owner review.</p>
          <p>
            Ready orders are offered to eligible couriers based on location and
            verified capacity. A pickup code verifies store handover and a
            delivery code verifies receipt. Tracking shows the latest available
            location where the courier has shared it.
          </p>
        </>
      ),
    },
    "seller-policy": {
      title: "Seller policy",
      body: (
        <>
          <p>Draft for owner review.</p>
          <p>
            Register as a wholesaler, complete business onboarding, and submit
            your stores for verification. Use exact catalog packages and
            maintain current stock. Confirmed orders retain the original prices
            and delivery charges.
          </p>
        </>
      ),
    },
    offline: {
      title: "Connection required",
      body: (
        <p>
          Reconnect to browse current stock, place an order, make a payment or
          check delivery status.
        </p>
      ),
    },
    privacy: {
      title: "Privacy Policy",
      body: (
        <>
          <p>
            The prototype stores account and business profile details so you can
            sign in and save your setup. Location coordinates are optional. Your
            browser requests permission when you select the current location
            button.
          </p>
          <p>
            Passwords are hashed. Optional driving licence details are encrypted
            and excluded from profile responses. Treat prototype accounts as
            test accounts and avoid entering real identity details unless your
            coordinator requests them.
          </p>
          <p>
            For access or removal requests,{" "}
            <Link href="/contact">contact your prototype coordinator</Link>.
          </p>
        </>
      ),
    },
    terms: {
      title: "Terms and Conditions",
      body: (
        <>
          <p>
            Use {site.name} for authorised prototype testing. Keep your
            credentials private and enter only information you may share.
          </p>
          <p>
            The local pilot uses simulated payments and settlements. Commercial
            terms and service policies require approval before launch.
          </p>
        </>
      ),
    },
  }[info as InfoPage];
  return (
    <section className="wrap section info-page">
      <h1>{content.title}</h1>
      {content.body}
      {info === "contact" && contact && (
        <p>
          Email <a href={`mailto:${contact}`}>{contact}</a>
        </p>
      )}
      <Link href="/">Back to home</Link>
    </section>
  );
}
