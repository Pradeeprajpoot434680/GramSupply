"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Bell,
  ChevronDown,
  Home,
  MapPin,
  Menu,
  Search,
  ShoppingCart,
  Store,
  UserRound,
  ClipboardList,
} from "lucide-react";
import { roles, type Role } from "@/modules/auth/roles";
import { useRef, useState } from "react";
import { signOut } from "next-auth/react";
import { Button } from "@/components/ui/button";

const menus = {
  SHOPKEEPER: ["Overview", "Profile", "Addresses", "Settings"],
  WHOLESALER: [
    "Overview",
    "Onboarding",
    "My Stores",
    "Product Requests",
    "Products",
    "Inventory",
    "Orders",
    "Deliveries",
    "Sales Analytics",
    "Finance",
    "Settlements",
    "Payments",
    "Profile",
    "Support",
    "Settings",
  ],
  DELIVERY_PERSON: [
    "Overview",
    "Onboarding",
    "Available Deliveries",
    "Active Delivery",
    "Delivery History",
    "Vehicle",
    "Verification",
    "Earnings",
    "Payouts",
    "Profile",
    "Support",
    "Settings",
  ],
  ADMIN: [
    "Overview",
    "Users",
    "Reviews",
    "System Health",
    "Shopkeepers",
    "Wholesalers",
    "Delivery Partners",
    "Deliveries",
    "Delivery Payout Policies",
    "Finance",
    "Stores",
    "Product Catalog",
    "Delivery Costs",
    "Audit Logs",
    "Orders",
    "Payments",
    "Checkouts",
    "Refunds",
    "Revenue",
    "Profile",
    "Support",
    "Settings",
  ],
} as const;
const live = new Set([
  "Overview",
  "Onboarding",
  "Profile",
  "Addresses",
  "Settings",
  "Support",
]);

function RoleLinks({
  role,
  onNavigate,
  selectedStore,
}: {
  role: Role;
  onNavigate?: () => void;
  selectedStore?: string;
}) {
  const pathname = usePathname();
  const routeStore = pathname.match(
    /^\/wholesaler\/stores\/([a-f0-9-]{36})(?:\/|$)/,
  )?.[1];
  const store = routeStore ?? selectedStore;
  const shopLinks: Record<string, string> = {
    Orders: "/wholesaler/orders",
    Deliveries: "/wholesaler/deliveries",
    Finance: "/wholesaler/finance",
    Settlements: "/wholesaler/settlements",
    "My Stores": "/wholesaler/stores",
    "Product Requests": "/wholesaler/product-requests",
    Products: store
      ? `/wholesaler/stores/${store}/products`
      : "/wholesaler/stores",
    Inventory: store
      ? `/wholesaler/stores/${store}/inventory`
      : "/wholesaler/stores",
  };
  const adminLinks: Record<string, string> = {
    Orders: "/admin/orders",
    Users: "/admin/users",
    Reviews: "/admin/reviews",
    "System Health": "/admin/system-health",
    Deliveries: "/admin/deliveries",
    "Delivery Partners": "/admin/delivery-partners",
    "Delivery Payout Policies": "/admin/delivery-payout-policies",
    Finance: "/admin/finance",
    Revenue: "/admin/finance/revenue",
    Payments: "/admin/payments",
    Checkouts: "/admin/checkouts",
    Refunds: "/admin/refunds",
    Stores: "/admin/stores",
    "Product Catalog": "/admin/catalog",
    "Delivery Costs": "/admin/delivery-costs",
    "Audit Logs": "/admin/audit-logs",
  };
  const deliveryLinks: Record<string, string> = {
    "Available Deliveries": "/delivery/offers",
    "Active Delivery": "/delivery/active",
    "Delivery History": "/delivery/history",
    Vehicle: "/delivery/vehicle",
    Verification: "/delivery/verification",
    Earnings: "/delivery/earnings",
    Payouts: "/delivery/payouts",
  };
  return (
    <nav aria-label={`${roles[role].title} dashboard`} className="role-links">
      {menus[role].map((label) => {
        const extra =
          role === "WHOLESALER"
            ? shopLinks[label]
            : role === "ADMIN"
              ? adminLinks[label]
              : role === "DELIVERY_PERSON"
                ? deliveryLinks[label]
                : undefined;
        const href =
          extra ??
          (label === "Overview"
            ? roles[role].path
            : `${roles[role].path}/${label.toLowerCase()}`);
        return extra || live.has(label) ? (
          <Link
            key={label}
            href={href}
            onNavigate={onNavigate}
            aria-current={pathname === href ? "page" : undefined}
          >
            {label}
          </Link>
        ) : (
          <span key={label} aria-disabled="true">
            {label}
            <small>Soon</small>
          </span>
        );
      })}
    </nav>
  );
}

export function Sidebar({
  role,
  selectedStore,
}: {
  role: Role;
  selectedStore?: string;
}) {
  const drawer = useRef<HTMLDetailsElement>(null);
  return (
    <aside className="sidebar">
      <details className="desktop-sidebar" open>
        <summary>
          <Menu size={19} /> <span>Dashboard menu</span>
        </summary>
        <RoleLinks role={role} selectedStore={selectedStore} />
      </details>
      <details className="mobile-sidebar" ref={drawer}>
        <summary>
          <Menu size={19} /> <span>Dashboard menu</span>
        </summary>
        <RoleLinks
          role={role}
          selectedStore={selectedStore}
          onNavigate={() => {
            if (drawer.current) drawer.current.open = false;
          }}
        />
      </details>
    </aside>
  );
}
export function LogoutButton() {
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  return (
    <div className="logout">
      <Button
        variant="outline"
        disabled={pending}
        onClick={async () => {
          setPending(true);
          setFailed(false);
          try {
            await signOut({ callbackUrl: "/login" });
          } catch {
            setPending(false);
            setFailed(true);
          }
        }}
      >
        {pending ? "Logging out…" : "Log out"}
      </Button>
      {failed && <p role="alert">Unable to log out. Try again.</p>}
    </div>
  );
}

export function DashboardHeaderControls({
  role,
  name,
  location,
}: {
  role: Role;
  name: string;
  location?: string;
}) {
  const root = roles[role].path;
  return (
    <>
      {role === "SHOPKEEPER" && (
        <>
          <Link className="location-link" href={`${root}/addresses`}>
            <MapPin size={20} />
            <span>
              <small>Deliver to</small>
              {location || "Add an address"}
            </span>
          </Link>
          <div className="disabled-search">
            <Search size={17} />
            <input
              disabled
              aria-label="Product search coming soon"
              placeholder="Product search · Coming soon"
            />
          </div>
          <button
            aria-label="Cart coming soon"
            className="icon-button shop-desktop"
            disabled
          >
            <ShoppingCart size={21} />
          </button>
          <button
            aria-label="Notifications coming soon"
            className="icon-button shop-desktop"
            disabled
          >
            <Bell size={20} />
          </button>
        </>
      )}
      {role !== "SHOPKEEPER" && (
        <span className="muted dashboard-role">
          {roles[role].title} dashboard
        </span>
      )}
      <details className="account-menu">
        <summary aria-label="Open account menu">
          <UserRound size={18} />
          <span>{name}</span>
          <ChevronDown size={14} />
        </summary>
        <div>
          <RoleLinks role={role} />
          <LogoutButton />
        </div>
      </details>
    </>
  );
}
export function ShopkeeperBottomNav() {
  const pathname = usePathname();
  return (
    <nav className="bottom-nav" aria-label="Shopping shortcuts">
      <Link
        href="/shopkeeper"
        aria-current={pathname === "/shopkeeper" ? "page" : undefined}
      >
        <Home size={20} />
        Home
      </Link>
      <span aria-disabled="true" aria-label="Stores coming soon">
        <Store size={20} />
        Stores
      </span>
      <span aria-disabled="true" aria-label="Cart coming soon">
        <ShoppingCart size={20} />
        Cart
      </span>
      <span aria-disabled="true" aria-label="Orders coming soon">
        <ClipboardList size={20} />
        Orders
      </span>
      <Link
        href="/shopkeeper/profile"
        aria-current={pathname === "/shopkeeper/profile" ? "page" : undefined}
      >
        <UserRound size={20} />
        Account
      </Link>
    </nav>
  );
}
