import Link from "next/link";
import { buttonVariants } from "@/components/ui/button";
import { notFound } from "next/navigation";
import { dashboardUser } from "@/lib/authorization";
import { db } from "@/lib/db";
import { formatDate } from "@/lib/utils";
import { idSchema, queryValue, type Query } from "@/lib/trade";
import { listStores, ownedStore } from "@/modules/stores/repository";
import { weekdays } from "@/modules/stores/validation";
import {
  catalog,
  catalogOptions,
  productRelations,
} from "@/modules/catalog/repository";
import { assertProductListable } from "@/modules/store-products/service";
import {
  inventorySummary,
  listListings,
  storeListing,
} from "@/modules/store-products/repository";
import {
  getDefaultProductDeliveryCost,
  resolveProductDeliveryCost,
} from "@/modules/delivery-pricing/service";
import { inventoryHistory } from "@/modules/inventory/repository";
import { csvMaxRows } from "@/modules/store-products/import";
import { productRequests } from "@/modules/product-requests/service";
import { uploadsEnabled } from "@/modules/storage/service";
import {
  Badge,
  Cta,
  Empty,
  enumOptions,
  Filters,
  Heading,
  Metrics,
  packageText,
  PageLinks,
  rupees,
  TradeImage,
  type Filter,
} from "./common";
import { FixedAction, ImageControl } from "./forms";
import { LocationMap } from "./map-loader";
import {
  CsvImport,
  ListingForm,
  RequestForm,
  StockControl,
} from "./operations";
import { StoreWizard, type StoreFormValues } from "./store-wizard";

const seller = "/wholesaler";
const storesPath = `${seller}/stores`;
const requestsPath = `${seller}/product-requests`;
const verificationFilter: Filter = {
  name: "verification",
  label: "Verification",
  options: enumOptions(["PENDING", "VERIFIED", "REJECTED"]),
};
const storeFilter: Filter = {
  name: "status",
  label: "Store status",
  options: enumOptions([
    "ACTIVE",
    "INACTIVE",
    "SUSPENDED",
    "TEMPORARILY_CLOSED",
  ]),
};
const listingFilters: Filter[] = [
  {
    name: "status",
    label: "Listing status",
    options: enumOptions([
      "ACTIVE",
      "INACTIVE",
      "OUT_OF_STOCK",
      "DISCONTINUED",
    ]),
  },
  {
    name: "stock",
    label: "Stock",
    options: [
      ["in", "In stock"],
      ["low", "Low stock"],
      ["out", "Out of stock"],
    ],
  },
  {
    name: "sort",
    label: "Sort by",
    options: [
      ["newest", "Newest"],
      ["oldest", "Oldest"],
      ["price-asc", "Lowest price"],
      ["price-desc", "Highest price"],
    ],
  },
];
export const requestFilter: Filter = {
  name: "status",
  label: "Review status",
  options: enumOptions(["PENDING", "APPROVED", "REJECTED"]),
};
export function StoreFilters({ query }: { query: Query }) {
  return <Filters query={query} filters={[storeFilter, verificationFilter]} />;
}
export async function taxonFilters(admin = false): Promise<Filter[]> {
  const options = await catalogOptions(admin);
  return [
    {
      name: "category",
      label: "Category",
      options: options.categories.map(({ id, name }) => [id, name]),
    },
    {
      name: "brand",
      label: "Brand",
      options: options.brands.map(({ id, name }) => [id, name]),
    },
  ];
}
function matchId(value: string) {
  const id = idSchema.safeParse(value);
  if (!id.success) notFound();
  return id.data;
}
async function sellerStore(ownerId: string, rawId: string) {
  const id = matchId(rawId);
  const found = await db.store.findFirst({
    where: { id, ownerId },
    select: { id: true },
  });
  if (!found) notFound();
  return ownedStore(ownerId, id);
}
export function StoreLocation({
  store,
}: {
  store: {
    addressLine1: string;
    addressLine2: string | null;
    village: string | null;
    landmark: string | null;
    city: string | null;
    district: string;
    state: string;
    postalCode: string;
    latitude: number;
    longitude: number;
  };
}) {
  return (
    <section className="panel page-stack">
      <h2>Store address</h2>
      <p>
        {[
          store.addressLine1,
          store.addressLine2,
          store.village,
          store.landmark,
          store.city,
          store.district,
          store.state,
          store.postalCode,
        ]
          .filter(Boolean)
          .join(", ")}
      </p>
      <p className="muted">
        {store.latitude.toFixed(6)}, {store.longitude.toFixed(6)}
      </p>
      <LocationMap lat={store.latitude} lng={store.longitude} />
    </section>
  );
}
function StoreTabs({ id }: { id: string }) {
  const path = `${storesPath}/${id}`;
  return (
    <nav className="trade-tabs" aria-label="Store sections">
      <Link href={path}>Overview</Link>
      <Link href={`${path}/products`}>Products</Link>
      <Link href={`${path}/inventory`}>Inventory</Link>
      <Link href={`${path}/orders`}>Orders</Link>
      <Link href={`${path}/edit`}>Settings</Link>
    </nav>
  );
}
export async function SellerStorePages({
  parts,
  query,
}: {
  parts: string[];
  query: Query;
}) {
  const user = await dashboardUser("WHOLESALER");
  const [first, section, third, fourth] = parts;
  if (!first) {
    const { items, pagination } = await listStores(query, user.id);
    return (
      <div className="page-stack">
        <Heading
          title="My stores"
          description="Manage wholesale locations and review their verification status."
        >
          <Cta href={`${storesPath}/new`}>Register new store</Cta>
        </Heading>
        <StoreFilters query={query} />
        {!items.length && (
          <Empty>
            No stores match this view. Register a new store or change your
            filters.
          </Empty>
        )}
        <div className="trade-card-grid">
          {items.map((store) => (
            <article className="panel trade-store-card" key={store.id}>
              <TradeImage
                url={store.coverImageUrl ?? store.logoUrl}
                alt=""
                variant="cover"
              />
              <h2>{store.name}</h2>
              <p>
                {store.village || store.city || store.district}, {store.state}
              </p>
              <div className="actions">
                <Badge value={store.verificationStatus} />
                <Badge value={store.status} />
              </div>
              <p>
                {store._count.products} listings · {store.lowStock} low stock
              </p>
              <div className="actions">
                <Cta href={`${storesPath}/${store.id}`}>Manage store</Cta>
                <Cta href={`${storesPath}/${store.id}/edit`} outline>
                  Edit store
                </Cta>
              </div>
            </article>
          ))}
        </div>
        <PageLinks result={pagination} query={query} />
      </div>
    );
  }
  if (first === "new" && parts.length === 1)
    return (
      <div className="page-stack">
        <Heading
          title="Register a wholesale store"
          description="Save the store’s address and operating details for review."
        />
        <StoreWizard
          enabled={uploadsEnabled()}
          defaults={{
            contactName: user.name,
            contactPhone: user.phone ?? "",
            contactEmail: user.email,
          }}
        />
      </div>
    );
  if (parts.length > 4) notFound();
  const store = await sellerStore(user.id, first);
  const path = `${storesPath}/${store.id}`;
  if (section === "edit" && parts.length === 2) {
    const defaults: Partial<StoreFormValues> = {
      name: store.name,
      description: store.description ?? "",
      contactName: store.contactName,
      contactPhone: store.contactPhone,
      contactEmail: store.contactEmail,
      gstNumber: store.gstNumber ?? "",
      businessLicenseNumber: store.businessLicenseNumber ?? "",
      addressLine1: store.addressLine1,
      addressLine2: store.addressLine2 ?? "",
      village: store.village ?? "",
      landmark: store.landmark ?? "",
      city: store.city ?? "",
      district: store.district,
      state: store.state,
      postalCode: store.postalCode,
      latitude: String(store.latitude),
      longitude: String(store.longitude),
      minimumOrderAmount: store.minimumOrderAmount.toFixed(2),
      hours: store.hours.map((day) => ({
        dayOfWeek: day.dayOfWeek,
        isClosed: day.isClosed,
        openingTime: day.openingTime ?? "",
        closingTime: day.closingTime ?? "",
      })),
    };
    return (
      <div className="page-stack">
        <Heading title="Store settings" description={store.name} />
        <StoreTabs id={store.id} />
        {store.status === "SUSPENDED" ? (
          <Empty>
            This store is suspended. Contact your administrator to request
            review.
          </Empty>
        ) : (
          <>
            <p className="notice">
              Changes to the store name, address, location or business identity
              require verification again.
            </p>
            <StoreWizard
              id={store.id}
              defaults={defaults}
              enabled={uploadsEnabled()}
            />
            <div className="trade-card-grid">
              <ImageControl
                kind="store-logo"
                id={store.id}
                title="Store logo"
                enabled={uploadsEnabled()}
                images={store.logoUrl ? [{ url: store.logoUrl }] : []}
              />
              <ImageControl
                kind="store-cover"
                id={store.id}
                title="Store cover image"
                enabled={uploadsEnabled()}
                images={
                  store.coverImageUrl ? [{ url: store.coverImageUrl }] : []
                }
              />
            </div>
          </>
        )}
      </div>
    );
  }
  if (!section) {
    const summary = await inventorySummary(user.id, store.id);
    return (
      <div className="page-stack">
        <Heading
          title={store.name}
          description={store.description ?? undefined}
        >
          <Cta href={`${path}/edit`} outline>
            Edit store
          </Cta>
        </Heading>
        <StoreTabs id={store.id} />
        <section className="panel page-stack">
          {store.coverImageUrl && (
            <TradeImage url={store.coverImageUrl} alt="" variant="cover" />
          )}
          <div className="actions">
            {store.logoUrl && (
              <TradeImage url={store.logoUrl} alt="Store logo" />
            )}
            <Badge value={store.verificationStatus} />
            <Badge value={store.status} />
          </div>
          {store.rejectionReason && (
            <p className="notice error">{store.rejectionReason}</p>
          )}
          {store.verificationStatus === "PENDING" && (
            <p className="notice">
              Your store is awaiting review. You can prepare listings while it
              is pending.
            </p>
          )}
          <dl className="trade-details">
            <div>
              <dt>Contact</dt>
              <dd>
                {store.contactName} · {store.contactPhone} ·{" "}
                {store.contactEmail}
              </dd>
            </div>
            <div>
              <dt>Minimum order</dt>
              <dd>{rupees(store.minimumOrderAmount)}</dd>
            </div>
          </dl>
          {store.verificationStatus === "VERIFIED" &&
            store.status !== "SUSPENDED" && (
              <div className="actions">
                {(store.status === "ACTIVE"
                  ? (["TEMPORARILY_CLOSED", "INACTIVE"] as const)
                  : (["ACTIVE"] as const)
                ).map((status) => (
                  <FixedAction
                    key={status}
                    operation="store-status"
                    ids={[store.id]}
                    input={status}
                    submit={
                      status === "ACTIVE"
                        ? "Open store"
                        : status === "INACTIVE"
                          ? "Mark inactive"
                          : "Close temporarily"
                    }
                    confirm="Change this store's operating status?"
                  />
                ))}
              </div>
            )}
        </section>
        <Metrics
          items={[
            ["Listings", summary.total],
            ["Sellable packages", summary.sellable.toString()],
            ["Low-stock listings", summary.low],
            ["Out of stock", summary.out],
          ]}
        />
        <div className="trade-card-grid">
          <StoreLocation store={store} />
          <section className="panel">
            <h2>Operating hours</h2>
            <p className="muted">Asia/Kolkata</p>
            <ul className="trade-preview">
              {store.hours.map((day) => (
                <li key={day.id}>
                  <strong>{weekdays[day.dayOfWeek]}</strong>
                  <span>
                    {day.isClosed
                      ? "Closed"
                      : `${day.openingTime}–${day.closingTime}`}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    );
  }
  if (section === "products" && third === "new" && !fourth)
    return (
      <AddProduct
        ownerId={user.id}
        storeId={store.id}
        path={path}
        query={query}
      />
    );
  if (section === "products" && third === "import" && !fourth)
    return (
      <div className="page-stack">
        <Heading title="Bulk product import" description={store.name}>
          <Link
            href={`${storesPath}/template`}
            download
            prefetch={false}
            className={buttonVariants("outline")}
          >
            CSV template
          </Link>
        </Heading>
        <StoreTabs id={store.id} />
        {store.status === "SUSPENDED" ? (
          <Empty>This store is suspended.</Empty>
        ) : (
          <CsvImport storeId={store.id} limit={csvMaxRows()} />
        )}
      </div>
    );
  if (section === "products" && third && (!fourth || fourth === "edit"))
    return (
      <ListingDetail
        storeId={store.id}
        listingId={matchId(third)}
        editing={fourth === "edit"}
        writable={store.status !== "SUSPENDED"}
      />
    );
  if (section === "inventory" && third === "history" && !fourth) {
    const listing = idSchema.safeParse(queryValue(query, "listing")).data;
    const { items, pagination } = await inventoryHistory(
      user.id,
      store.id,
      query,
      listing,
    );
    return (
      <div className="page-stack">
        <Heading title="Stock movement history" description={store.name} />
        <StoreTabs id={store.id} />
        {!items.length && <Empty>No stock movements yet.</Empty>}
        <ul className="trade-records">
          {items.map((item) => (
            <li className="panel trade-line" key={item.id}>
              <div>
                <strong>{item.listing.product.name}</strong>
                <p>
                  {item.listing.product.sku} · {formatDate(item.createdAt)}
                </p>
              </div>
              <span>
                {item.movementType.toLowerCase().replaceAll("_", " ")}
              </span>
              <span>
                {item.previousStock} → {item.newStock} packages
              </span>
              <span>{item.reason || "—"}</span>
            </li>
          ))}
        </ul>
        <PageLinks result={pagination} query={query} />
      </div>
    );
  }
  if ((section === "products" || section === "inventory") && !third)
    return (
      <ListingList
        ownerId={user.id}
        storeId={store.id}
        storeName={store.name}
        query={query}
        inventory={section === "inventory"}
        writable={store.status !== "SUSPENDED"}
      />
    );
  notFound();
}

async function ProductHeader({ id }: { id: string }) {
  const product = await db.masterProduct.findUnique({
    where: { id },
    include: productRelations,
  });
  if (!product) notFound();
  return (
    <section className="panel trade-line">
      <TradeImage
        url={product.images[0]?.imageUrl}
        alt={product.images[0]?.altText ?? ""}
      />
      <div>
        <h2>{product.name}</h2>
        <p>
          {product.sku} · {product.category.name} · {packageText(product)}
        </p>
        {product.description && <p>{product.description}</p>}
      </div>
    </section>
  );
}
async function AddProduct({
  ownerId,
  storeId,
  path,
  query,
}: {
  ownerId: string;
  storeId: string;
  path: string;
  query: Query;
}) {
  const store = await ownedStore(ownerId, storeId);
  const selected = idSchema.safeParse(queryValue(query, "product")).data;
  const title = (
    <Heading
      title={selected ? "Configure listing" : "Add a product"}
      description={store.name}
    >
      <Cta href={`${path}/products`} outline>
        Back to products
      </Cta>
    </Heading>
  );
  if (store.status === "SUSPENDED")
    return (
      <div className="page-stack">
        {title}
        <Empty>This store is suspended.</Empty>
      </div>
    );
  if (selected) {
    try {
      await assertProductListable(db, selected);
    } catch {
      notFound();
    }
    const [charge, existing] = await Promise.all([
      resolveProductDeliveryCost(selected),
      db.storeProduct.findUnique({
        where: { storeId_productId: { storeId, productId: selected } },
        select: { id: true },
      }),
    ]);
    return (
      <div className="page-stack">
        {title}
        <StoreTabs id={storeId} />
        <ProductHeader id={selected} />
        {existing ? (
          <Cta href={`${path}/products/${existing.id}`}>
            Manage existing listing
          </Cta>
        ) : (
          <ListingForm
            storeId={storeId}
            productId={selected}
            charge={charge.toFixed(2)}
          />
        )}
      </div>
    );
  }
  const [{ items, pagination }, filters, defaultCost] = await Promise.all([
    catalog(query, false, storeId),
    taxonFilters(),
    getDefaultProductDeliveryCost(),
  ]);
  return (
    <div className="page-stack">
      {title}
      <StoreTabs id={storeId} />
      <Filters
        query={query}
        filters={filters}
        placeholder="Product name, SKU or barcode"
      />
      {!items.length && <Empty>No catalog products match the filters.</Empty>}
      <div className="trade-card-grid">
        {items.map((product) => (
          <article className="panel trade-product-card" key={product.id}>
            <TradeImage
              url={product.images[0]?.imageUrl}
              alt={product.images[0]?.altText ?? ""}
            />
            <h2>{product.name}</h2>
            <p>
              {product.sku} · {product.category.name}
            </p>
            <p>{packageText(product)}</p>
            <p>
              Delivery {rupees(product.deliveryCost?.cost ?? defaultCost)} per
              package
            </p>
            {product._count.listings ? (
              <Badge value="ALREADY_LISTED" />
            ) : (
              <Cta href={`${path}/products/new?product=${product.id}`}>
                Select product
              </Cta>
            )}
          </article>
        ))}
      </div>
      <PageLinks result={pagination} query={query} />
      <p>
        Can’t find your product?{" "}
        <Link href={`${requestsPath}/new?store=${storeId}`}>
          Request a new product
        </Link>
        .
      </p>
    </div>
  );
}
function stockBadge(listing: {
  status: string;
  sellableStock: number;
  lowStockThreshold: number;
}) {
  if (listing.status === "INACTIVE" || listing.status === "DISCONTINUED")
    return listing.status;
  return !listing.sellableStock
    ? "OUT_OF_STOCK"
    : listing.sellableStock <= listing.lowStockThreshold
      ? "LOW_STOCK"
      : "IN_STOCK";
}
async function ListingList({
  ownerId,
  storeId,
  storeName,
  query,
  inventory,
  writable,
}: {
  ownerId: string;
  storeId: string;
  storeName: string;
  query: Query;
  inventory: boolean;
  writable: boolean;
}) {
  const path = `${storesPath}/${storeId}`;
  const [{ items, pagination }, filters, summary] = await Promise.all([
    listListings(ownerId, storeId, query),
    taxonFilters(true),
    inventory ? inventorySummary(ownerId, storeId) : null,
  ]);
  return (
    <div className="page-stack">
      <Heading
        title={inventory ? "Inventory" : "Store products"}
        description={storeName}
      >
        {inventory ? (
          <Cta href={`${path}/inventory/history`} outline>
            Stock history
          </Cta>
        ) : (
          writable && (
            <>
              <Cta href={`${path}/products/new`}>Add product</Cta>
              <Cta href={`${path}/products/import`} outline>
                Bulk upload
              </Cta>
            </>
          )
        )}
      </Heading>
      <StoreTabs id={storeId} />
      {summary && (
        <>
          <Metrics
            items={[
              ["Listed products", summary.total],
              ["Sellable packages", summary.sellable.toString()],
              ["Low-stock listings", summary.low],
              ["Out-of-stock listings", summary.out],
            ]}
          />
          <p className="muted">
            Checkout automatically reserves packages and reduces sellable stock.
            Verified pickup deducts the reserved packages from on-hand stock.
            Add stock here when new packages arrive.
          </p>
        </>
      )}
      <Filters
        query={query}
        filters={[...filters, ...listingFilters]}
        placeholder="Product name, SKU or barcode"
      />
      {!items.length && <Empty>No listings match this view.</Empty>}
      <ul className="trade-records">
        {items.map((item) => (
          <li className="panel trade-listing-row" key={item.id}>
            <div className="trade-line product-name">
              <TradeImage
                url={item.product.images[0]?.imageUrl}
                alt={item.product.images[0]?.altText ?? ""}
              />
              <div>
                <Link href={`${path}/products/${item.id}`}>
                  <strong>{item.product.name}</strong>
                </Link>
                <p>
                  {item.product.sku}
                  {item.sellerSku ? ` · ${item.sellerSku}` : ""}
                </p>
                <p>
                  {item.product.category.name} · {packageText(item.product)}
                </p>
              </div>
            </div>
            <dl className="trade-details">
              {inventory ? (
                <>
                  <div>
                    <dt>On hand</dt>
                    <dd>{item.availableStock}</dd>
                  </div>
                  <div>
                    <dt>Reserved</dt>
                    <dd>{item.reservedStock}</dd>
                  </div>
                  <div>
                    <dt>Low threshold</dt>
                    <dd>{item.lowStockThreshold}</dd>
                  </div>
                  <div>
                    <dt>Last updated</dt>
                    <dd>{formatDate(item.updatedAt)}</dd>
                  </div>
                </>
              ) : (
                <>
                  <div>
                    <dt>Wholesale price</dt>
                    <dd>{rupees(item.sellingPrice)}</dd>
                  </div>
                  <div>
                    <dt>Delivery</dt>
                    <dd>{rupees(item.deliveryCost)}</dd>
                  </div>
                </>
              )}
              <div>
                <dt>Sellable</dt>
                <dd>{item.sellableStock}</dd>
              </div>
              <div>
                <dt>{inventory ? "Stock status" : "Listing status"}</dt>
                <dd>
                  <Badge value={inventory ? stockBadge(item) : item.status} />
                </dd>
              </div>
            </dl>
            <div className="trade-row-actions">
              {inventory && writable && (
                <StockControl
                  storeId={storeId}
                  listingId={item.id}
                  stock={item.availableStock}
                  reserved={item.reservedStock}
                />
              )}
              {inventory ? (
                <Cta
                  href={`${path}/inventory/history?listing=${item.id}`}
                  outline
                >
                  History
                </Cta>
              ) : (
                writable && (
                  <Cta href={`${path}/products/${item.id}/edit`} outline>
                    Edit listing
                  </Cta>
                )
              )}
            </div>
          </li>
        ))}
      </ul>
      <PageLinks result={pagination} query={query} />
    </div>
  );
}
async function ListingDetail({
  storeId,
  listingId,
  editing,
  writable,
}: {
  storeId: string;
  listingId: string;
  editing: boolean;
  writable: boolean;
}) {
  if (
    !(await db.storeProduct.findUnique({
      where: { id: listingId, storeId },
      select: { id: true },
    }))
  )
    notFound();
  const listing = await storeListing(storeId, listingId);
  const path = `${storesPath}/${storeId}`;
  const history = await db.productPriceHistory.findMany({
    where: { storeProductId: listingId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: 20,
  });
  return (
    <div className="page-stack">
      <Heading
        title={editing ? "Edit listing" : listing.product.name}
        description={listing.product.sku}
      >
        {writable && !editing && (
          <Cta href={`${path}/products/${listingId}/edit`}>Edit listing</Cta>
        )}
        <Cta href={`${path}/products`} outline>
          All products
        </Cta>
      </Heading>
      <StoreTabs id={storeId} />
      <ProductHeader id={listing.productId} />
      {editing && writable ? (
        <ListingForm
          storeId={storeId}
          productId={listing.productId}
          listingId={listingId}
          charge={listing.deliveryCost.toFixed(2)}
          values={{
            sellingPrice: listing.sellingPrice.toFixed(2),
            minimumOrderQuantity: listing.minimumOrderQuantity,
            maximumOrderQuantity: listing.maximumOrderQuantity,
            lowStockThreshold: listing.lowStockThreshold,
            sellerSku: listing.sellerSku,
          }}
        />
      ) : (
        <section className="panel page-stack">
          <dl className="trade-details">
            <div>
              <dt>Wholesale price</dt>
              <dd>{rupees(listing.sellingPrice)}</dd>
            </div>
            <div>
              <dt>Delivery charge</dt>
              <dd>{rupees(listing.deliveryCost)}</dd>
            </div>
            <div>
              <dt>Sellable packages</dt>
              <dd>{listing.sellableStock}</dd>
            </div>
            <div>
              <dt>Status</dt>
              <dd>
                <Badge value={listing.status} />
              </dd>
            </div>
          </dl>
          <div className="actions">
            {writable && (
              <>
                <StockControl
                  storeId={storeId}
                  listingId={listingId}
                  stock={listing.availableStock}
                  reserved={listing.reservedStock}
                />
                {(listing.status === "ACTIVE" ||
                listing.status === "OUT_OF_STOCK"
                  ? ["INACTIVE", "DISCONTINUED"]
                  : ["ACTIVE"]
                ).map((status) => (
                  <FixedAction
                    key={status}
                    operation="listing-status"
                    ids={[storeId, listingId]}
                    input={status}
                    submit={
                      status === "ACTIVE"
                        ? "Activate"
                        : status === "INACTIVE"
                          ? "Deactivate"
                          : "Discontinue"
                    }
                    confirm="Change the listing status?"
                  />
                ))}
              </>
            )}
            <Cta
              href={`${path}/inventory/history?listing=${listingId}`}
              outline
            >
              Stock history
            </Cta>
          </div>
        </section>
      )}
      <section className="panel page-stack">
        <h2>Recent price history</h2>
        {!history.length && <p>No wholesale price changes yet.</p>}
        <ul className="trade-preview">
          {history.map((row) => (
            <li key={row.id}>
              <strong>
                {rupees(row.previousPrice)} → {rupees(row.newPrice)}
              </strong>
              <span>
                {formatDate(row.createdAt)}
                {row.reason ? ` · ${row.reason}` : ""}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

export async function SellerRequestPages({
  parts,
  query,
}: {
  parts: string[];
  query: Query;
}) {
  const user = await dashboardUser("WHOLESALER");
  const [first] = parts;
  if (parts.length > 1) notFound();
  if (first === "new") {
    const [stores, { categories }] = await Promise.all([
      db.store.findMany({
        where: { ownerId: user.id, status: { not: "SUSPENDED" } },
        select: { id: true, name: true },
        orderBy: { name: "asc" },
      }),
      catalogOptions(),
    ]);
    return (
      <div className="page-stack">
        <Heading
          title="Request a catalog product"
          description="Tell the catalog team about the exact package you need."
        />
        {!stores.length ? (
          <Empty>
            Register a store first.{" "}
            <Link href={`${storesPath}/new`}>Register store</Link>
          </Empty>
        ) : (
          <section className="panel">
            <RequestForm
              stores={stores}
              categories={categories}
              selected={
                stores.find((store) => store.id === queryValue(query, "store"))
                  ?.id
              }
              enabled={uploadsEnabled()}
            />
          </section>
        )}
      </div>
    );
  }
  if (first) {
    const item = await db.productRequest.findUnique({
      where: { id: matchId(first), requestedBy: user.id },
      include: {
        store: { select: { name: true, status: true } },
        approvedProduct: { select: { sku: true } },
      },
    });
    if (!item) notFound();
    return (
      <div className="page-stack">
        <Heading title={item.productName} description={item.store.name}>
          <Cta href={requestsPath} outline>
            All requests
          </Cta>
        </Heading>
        <section className="panel">
          <Badge value={item.status} />
          <p>{item.packagingDetails}</p>
          {item.description && <p>{item.description}</p>}
          {item.adminRemarks && <p>{item.adminRemarks}</p>}
          {item.approvedProduct && (
            <p>
              Approved master SKU <strong>{item.approvedProduct.sku}</strong>
            </p>
          )}
        </section>
        {item.status === "PENDING" && item.store.status !== "SUSPENDED" ? (
          <ImageControl
            kind="product-request"
            id={item.id}
            title="Request image"
            enabled={uploadsEnabled()}
            images={item.imageUrl ? [{ url: item.imageUrl }] : []}
          />
        ) : (
          item.imageUrl && (
            <TradeImage
              url={item.imageUrl}
              alt={item.productName}
              variant="cover"
            />
          )
        )}
      </div>
    );
  }
  const { items, pagination } = await productRequests(query, user.id);
  return (
    <div className="page-stack">
      <Heading title="Product requests">
        <Cta href={`${requestsPath}/new`}>Request a product</Cta>
      </Heading>
      <Filters query={query} filters={[requestFilter]} />
      {!items.length && <Empty>No product requests match this view.</Empty>}
      <ul className="trade-records">
        {items.map((item) => (
          <li className="panel trade-line" key={item.id}>
            <div>
              <Link href={`${requestsPath}/${item.id}`}>
                <strong>{item.productName}</strong>
              </Link>
              <p>
                {item.packagingDetails} · {item.store.name}
              </p>
            </div>
            <Badge value={item.status} />
            <span>
              {item.approvedProduct?.sku ?? formatDate(item.createdAt)}
            </span>
          </li>
        ))}
      </ul>
      <PageLinks result={pagination} query={query} />
    </div>
  );
}
