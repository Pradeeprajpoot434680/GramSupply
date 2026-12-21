import Link from "next/link";
import { dashboardUser } from "@/lib/authorization";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/utils";
import { pageQuery, pagination, type Query } from "@/lib/trade";
import { sellerSelection } from "@/modules/stores/selection";
import { inventorySummary } from "@/modules/store-products/repository";
import { inventoryHistory } from "@/modules/inventory/repository";
import {
  Badge,
  Cta,
  Empty,
  Heading,
  Metrics,
  PageLinks,
  rupees,
} from "./common";
import { FixedAction } from "./forms";

export async function SellerOverview() {
  const user = await dashboardUser("WHOLESALER");
  const [{ selected }, profile, storeCounts] = await Promise.all([
    sellerSelection(user.id),
    db.wholesalerProfile.findUnique({
      where: { userId: user.id },
      select: {
        businessName: true,
        verificationStatus: true,
        onboardingCompleted: true,
      },
    }),
    db.store.groupBy({
      by: ["verificationStatus"],
      where: { ownerId: user.id },
      _count: { _all: true },
    }),
  ]);
  const [metrics, recent, attention] = await Promise.all([
    inventorySummary(user.id, selected),
    selected ? inventoryHistory(user.id, selected, { pageSize: "5" }) : null,
    selected
      ? db.storeProduct.findMany({
          where: {
            storeId: selected,
            status: { in: ["ACTIVE", "OUT_OF_STOCK"] },
            sellableStock: { lte: db.storeProduct.fields.lowStockThreshold },
          },
          take: 5,
          orderBy: [{ sellableStock: "asc" }, { id: "asc" }],
          include: { product: { select: { name: true, sku: true } } },
        })
      : [],
  ]);
  const byStatus = (status: string) =>
    storeCounts.find((row) => row.verificationStatus === status)?._count._all ??
    0;
  const path = selected
    ? `/wholesaler/stores/${selected}`
    : "/wholesaler/stores";
  return (
    <div className="page-stack">
      <Heading
        title={`Welcome, ${user.name}`}
        description={profile?.businessName ?? "Manage your wholesale business."}
      >
        <Cta href="/wholesaler/stores/new">Register store</Cta>
      </Heading>
      <div className="panel trade-line">
        <div>
          <strong>Business profile</strong>
          <p>
            {profile?.onboardingCompleted
              ? "Onboarding complete"
              : "Business details needed"}
          </p>
        </div>
        <Badge value={profile?.verificationStatus ?? "PENDING"} />
        <Cta href="/wholesaler/onboarding" outline>
          Business onboarding
        </Cta>
      </div>
      <Metrics
        items={[
          [
            "Total stores",
            storeCounts.reduce((total, row) => total + row._count._all, 0),
          ],
          ["Verified stores", byStatus("VERIFIED")],
          ["Pending stores", byStatus("PENDING")],
          ["Listed products", metrics.total],
          ["Active in-stock listings", metrics.active],
          ["Low stock", metrics.low],
          ["Out of stock", metrics.out],
          [
            "Estimated inventory selling value",
            rupees(metrics.value.toFixed(2)),
          ],
        ]}
      />
      <p className="muted">
        Inventory figures are for the selected store. The selling value estimate
        uses current prices and sellable stock.
      </p>
      <div className="trade-card-grid">
        <section className="panel page-stack">
          <h2>Recent stock movements</h2>
          {!recent?.items.length ? (
            <p>No stock movements yet.</p>
          ) : (
            <ul className="trade-preview">
              {recent.items.map((row) => (
                <li key={row.id}>
                  <strong>{row.listing.product.name}</strong>
                  <span>
                    {row.previousStock} → {row.newStock} ·{" "}
                    {formatDate(row.createdAt)}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {selected && (
            <Cta href={`${path}/inventory/history`} outline>
              All movements
            </Cta>
          )}
        </section>
        <section className="panel page-stack">
          <h2>Products requiring attention</h2>
          {!attention.length ? (
            <p>No low-stock or out-of-stock listings.</p>
          ) : (
            <ul className="trade-preview">
              {attention.map((row) => (
                <li key={row.id}>
                  <Link href={`${path}/products/${row.id}`}>
                    {row.product.name}
                  </Link>
                  <span>{row.sellableStock} sellable</span>
                </li>
              ))}
            </ul>
          )}
          {selected && (
            <Cta href={`${path}/inventory`} outline>
              Manage inventory
            </Cta>
          )}
        </section>
      </div>
    </div>
  );
}
export async function SellerNotifications({ query }: { query: Query }) {
  const user = await dashboardUser("WHOLESALER");
  const { page, pageSize, skip } = pageQuery(query);
  const where = { userId: user.id };
  const [items, total] = await Promise.all([
    db.notification.findMany({
      where,
      skip,
      take: pageSize,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    }),
    db.notification.count({ where }),
  ]);
  return (
    <div className="page-stack">
      <Heading
        title="Notifications"
        description="Store decisions, product reviews and stock alerts."
      >
        {!!total && (
          <FixedAction operation="notifications" submit="Mark all as read" />
        )}
      </Heading>
      {!items.length && <Empty>You have no notifications yet.</Empty>}
      <ul className="trade-records">
        {items.map((row) => (
          <li className="panel trade-line" key={row.id}>
            <div>
              <h2>{row.title}</h2>
              <p>{row.message}</p>
            </div>
            <span>{formatDate(row.createdAt)}</span>
            {!row.readAt && <Badge value="UNREAD" />}
            {row.resourceType === "store" && (
              <Cta href={`/wholesaler/stores/${row.resourceId}`} outline>
                Open store
              </Cta>
            )}
            {row.resourceType === "product-request" && (
              <Cta
                href={`/wholesaler/product-requests/${row.resourceId}`}
                outline
              >
                Open request
              </Cta>
            )}
          </li>
        ))}
      </ul>
      <PageLinks result={pagination(page, pageSize, total)} query={query} />
    </div>
  );
}
