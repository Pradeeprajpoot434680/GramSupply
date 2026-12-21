import Link from "next/link";
import {
  Bell,
  ClipboardList,
  Heart,
  Home,
  ShoppingCart,
  Store,
  UserRound,
} from "lucide-react";
import { dashboardUser } from "@/lib/authorization";
import { db } from "@/lib/db";
import { site } from "@/config/site";
import { listAddresses } from "@/modules/addresses/repository";
import { marketplaceLocation } from "@/modules/marketplace/location";
import { marketCategories } from "@/modules/marketplace/repository";
import { cartCount } from "@/modules/cart/service";
import { Brand } from "@/components/layout/brand";
import { PublicFooter } from "@/components/layout/public-shell";
import { LogoutButton } from "@/components/layout/dashboard-nav";
import { LocationPicker, MarketSearch } from "./controls";

export async function MarketplaceShell({
  children,
}: {
  children: React.ReactNode;
}) {
  const user = await dashboardUser("SHOPKEEPER");
  const [location, addresses, categories, count, notifications, unread] =
    await Promise.all([
      marketplaceLocation(user.id),
      listAddresses(user.id),
      marketCategories(),
      cartCount(user.id),
      db.notification.findMany({
        where: { userId: user.id },
        select: { id: true, title: true, message: true },
        orderBy: { createdAt: "desc" },
        take: 5,
      }),
      db.notification.count({ where: { userId: user.id, readAt: null } }),
    ]);
  const address = location.address;
  return (
    <div className="market-shell">
      <header className="market-header">
        <div className="wrap market-header-main">
          <Brand href="/shopkeeper" />
          <div className="market-location">
            <span>
              {address
                ? `Deliver to ${address.village || address.city || address.district} ${address.postalCode}`
                : "Delivery location"}
            </span>
            <LocationPicker
              addresses={addresses}
              selected={address?.id}
              radius={location.radius}
              min={site.radius.min}
              max={site.radius.max}
            />
          </div>
          <MarketSearch userId={user.id} />
          <div className="market-tools">
            <details className="market-menu">
              <summary aria-label="Notifications">
                <Bell size={21} />
                {unread > 0 && (
                  <b aria-label={`${unread} unread notifications`}>{unread}</b>
                )}
              </summary>
              <div>
                <strong>Notifications</strong>
                {notifications.length ? (
                  notifications.map((item) => (
                    <p key={item.id}>
                      <strong>{item.title}</strong>
                      <br />
                      {item.message}
                    </p>
                  ))
                ) : (
                  <p>No notifications yet.</p>
                )}
              </div>
            </details>
            <Link href="/shopkeeper/wishlist" aria-label="Wishlist">
              <Heart size={21} />
            </Link>
            <Link
              className="market-desktop-cart"
              href="/shopkeeper/cart"
              aria-label={`Cart, ${count} packages`}
            >
              <ShoppingCart size={21} />
              {count > 0 && <b>{count}</b>}
            </Link>
            <details className="market-menu market-desktop-account">
              <summary aria-label="Account">
                <UserRound size={21} />
              </summary>
              <div>
                <strong>{user.name}</strong>
                <Link href="/shopkeeper/orders">Orders</Link>
                <Link href="/shopkeeper/profile">Profile</Link>
                <Link href="/shopkeeper/addresses">Addresses</Link>
                <Link href="/shopkeeper/settings">Settings</Link>
                <Link href="/shopkeeper/support">Support</Link>
                <LogoutButton />
              </div>
            </details>
          </div>
        </div>
        <nav
          className="wrap market-category-nav"
          aria-label="Marketplace categories"
        >
          <Link href="/shopkeeper/products">All categories</Link>
          {categories
            .filter((category) => !category.parentId)
            .map((category) => (
              <Link
                key={category.id}
                href={`/shopkeeper/categories/${category.slug}`}
              >
                {category.name}
              </Link>
            ))}
          <Link href="/shopkeeper/stores">Nearby stores</Link>
        </nav>
      </header>
      <main id="main" className="wrap market-main">
        {children}
      </main>
      <PublicFooter />
      <nav className="market-bottom" aria-label="Shopping navigation">
        <Link href="/shopkeeper">
          <Home size={20} />
          Home
        </Link>
        <Link href="/shopkeeper/stores">
          <Store size={20} />
          Stores
        </Link>
        <Link href="/shopkeeper/cart">
          <span>
            <ShoppingCart size={20} />
            {count > 0 && <b>{count}</b>}
          </span>
          Cart
        </Link>
        <Link href="/shopkeeper/orders">
          <ClipboardList size={20} />
          Orders
        </Link>
        <details className="market-menu market-mobile-account">
          <summary>
            <UserRound size={20} />
            Account
          </summary>
          <div>
            <Link href="/shopkeeper/profile">Profile</Link>
            <Link href="/shopkeeper/addresses">Addresses</Link>
            <Link href="/shopkeeper/settings">Settings</Link>
            <Link href="/shopkeeper/support">Support</Link>
            <Link href="/shopkeeper/wishlist">Wishlist</Link>
            <LogoutButton />
          </div>
        </details>
      </nav>
    </div>
  );
}
