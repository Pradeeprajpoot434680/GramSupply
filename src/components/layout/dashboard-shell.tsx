import { db } from "@/lib/db";
import { sellerSelection } from "@/modules/stores/selection";
import { StoreSelector } from "@/components/seller/store-selector";
import { dashboardUser } from "@/lib/authorization";
import { roles, type Role } from "@/modules/auth/roles";
import { defaultAddress } from "@/modules/addresses/repository";
import { Brand } from "./brand";
import {
  DashboardHeaderControls,
  ShopkeeperBottomNav,
  Sidebar,
} from "./dashboard-nav";

export async function DashboardShell({
  role,
  children,
}: {
  role: Role;
  children: React.ReactNode;
}) {
  const user = await dashboardUser(role);
  const address = role === "SHOPKEEPER" ? await defaultAddress(user.id) : null;
  const [selection, unread] =
    role === "WHOLESALER"
      ? await Promise.all([
          sellerSelection(user.id),
          db.notification.count({ where: { userId: user.id, readAt: null } }),
        ])
      : ([null, 0] as const);
  return (
    <div
      className={
        role === "SHOPKEEPER" ? "dashboard shop-dashboard" : "dashboard"
      }
    >
      <header className="dashboard-header">
        <Brand href={roles[role].path} />
        {selection && <StoreSelector selection={selection} unread={unread} />}
        <DashboardHeaderControls
          role={role}
          name={user.name}
          location={address?.village ?? address?.city ?? address?.district}
        />
      </header>
      <div className="dashboard-body">
        {role !== "SHOPKEEPER" && (
          <Sidebar role={role} selectedStore={selection?.selected} />
        )}
        <main id="main" className="dashboard-main">
          {children}
        </main>
      </div>
      {role === "SHOPKEEPER" && <ShopkeeperBottomNav />}
    </div>
  );
}
