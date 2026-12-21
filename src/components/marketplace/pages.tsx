import { PublishedReviews } from "@/components/reviews/published";
import Link from "next/link";
import { notFound } from "next/navigation";
import {
  ArrowRight,
  Heart,
  MapPin,
  PackageOpen,
  ShoppingCart,
  Store as StoreIcon,
  Truck,
} from "lucide-react";
import { PackagingType } from "@prisma/client";
import { dashboardUser } from "@/lib/authorization";
import { db } from "@/lib/db";
import { idSchema, queryValue, type Query } from "@/lib/trade";
import {
  marketplaceLocation,
  type Location,
} from "@/modules/marketplace/location";
import {
  marketCategories,
  marketProducts,
  marketStores,
  type MarketOffer,
  type MarketStore,
} from "@/modules/marketplace/repository";
import {
  marketProduct,
  marketStore,
  alternativeOffers,
} from "@/modules/marketplace/service";
import { validateCart } from "@/modules/cart/service";
import { weekdays } from "@/modules/stores/validation";
import {
  Badge,
  Cta,
  Empty,
  Heading,
  packageText,
  PageLinks,
  rupees,
  TradeImage,
} from "@/components/seller/common";
import { Purchase, SaveProduct, ViewedProduct } from "./controls";
import { DiscoveryMap } from "./map-loader";

const base = "/shopkeeper";
const productUrl = (id: string) => `${base}/products/${id}`;
const storeUrl = (slug: string) => `${base}/stores/${slug}`;
const alternativeUrl = (id: string) =>
  `${base}/products?equivalent=${id}&sort=total`;
const distance = (km: number) => `${km.toFixed(1)} km away`;
const maximum = (item: {
  sellableStock: number;
  maximumOrderQuantity: number | null;
}) =>
  Math.min(item.sellableStock, item.maximumOrderQuantity ?? item.sellableStock);
function normalizedPrice(item: MarketOffer) {
  const { baseUnit, unitQuantity, unitsPerPackage } = item.product;
  if (!["GRAM", "KILOGRAM", "MILLILITER", "LITER"].includes(baseUnit))
    return null;
  const amount = unitQuantity.mul(unitsPerPackage);
  const scaled =
    baseUnit === "GRAM" || baseUnit === "MILLILITER"
      ? amount.div(1000)
      : amount;
  const unit = baseUnit === "GRAM" || baseUnit === "KILOGRAM" ? "kg" : "L";
  return `${rupees(item.sellingPrice.div(scaled).toFixed(2))} / ${unit}`;
}
function PromptLocation() {
  return (
    <Empty>
      Set your delivery location in the header to see wholesalers and products
      nearby.
    </Empty>
  );
}
function SectionTitle({
  title,
  href,
  link,
}: {
  title: string;
  href?: string;
  link?: string;
}) {
  return (
    <div className="market-section-title">
      <h2>{title}</h2>
      {href && (
        <Link href={href}>
          {link ?? "View all"} <ArrowRight size={16} />
        </Link>
      )}
    </div>
  );
}
function StoreCard({ store }: { store: MarketStore }) {
  return (
    <article className="panel market-store-card">
      <Link
        href={storeUrl(store.slug)}
        className="market-image-link"
        aria-label={`Browse ${store.name}`}
      >
        <TradeImage
          url={store.coverImageUrl ?? store.logoUrl}
          alt=""
          variant="cover"
        />
      </Link>
      <div className="market-card-body">
        <h3>
          <Link href={storeUrl(store.slug)}>{store.name}</Link>
        </h3>
        <p>
          <MapPin size={16} /> {store.village || store.city || store.district} ·{" "}
          {distance(store.distanceKm)}
        </p>
        <p>
          {store.availableProducts} available listings · Minimum{" "}
          {rupees(store.minimumOrderAmount)}
        </p>
        <Badge value={store.open ? "OPEN_NOW" : "OUTSIDE_BUSINESS_HOURS"} />
        {!!store.categories.length && (
          <p>{store.categories.slice(0, 4).join(" · ")}</p>
        )}
        <Cta href={storeUrl(store.slug)} outline>
          Browse store
        </Cta>
      </div>
    </article>
  );
}
async function ProductGrid({
  items,
  userId,
}: {
  items: MarketOffer[];
  userId: string;
}) {
  if (!items.length)
    return <Empty>No available products match this view.</Empty>;
  const ids = items.map((item) => item.id);
  const [saved, lines] = await Promise.all([
    db.wishlistItem.findMany({
      where: { userId, storeProductId: { in: ids } },
      select: { storeProductId: true },
    }),
    db.cartItem.findMany({
      where: { cart: { userId }, storeProductId: { in: ids } },
      select: { id: true, quantity: true, storeProductId: true },
    }),
  ]);
  const saves = new Set(saved.map((item) => item.storeProductId));
  const cart = new Map(lines.map((item) => [item.storeProductId, item]));
  return (
    <div className="market-product-grid">
      {items.map((item) => {
        const line = cart.get(item.id);
        const product = item.product;
        return (
          <article className="panel market-product-card" key={item.id}>
            <Link
              href={productUrl(item.id)}
              className="market-image-link"
              aria-label={`View ${product.name}`}
            >
              <TradeImage
                url={product.images[0]?.imageUrl}
                alt={product.images[0]?.altText ?? ""}
                variant="cover"
              />
            </Link>
            <div className="market-card-body">
              {product.brand && <small>{product.brand.name}</small>}
              <h3>
                <Link href={productUrl(item.id)}>{product.name}</Link>
              </h3>
              <p className="market-package">{packageText(product)}</p>
              <p>
                <strong className="market-price">
                  {rupees(item.sellingPrice)}
                </strong>{" "}
                / package
              </p>
              {normalizedPrice(item) && (
                <small>{normalizedPrice(item)} product price</small>
              )}
              <p>
                Delivery {rupees(item.deliveryCost)} ·{" "}
                {rupees(item.sellingPrice.plus(item.deliveryCost))} total /
                package
              </p>
              <p>
                <Link href={storeUrl(item.store.slug)}>{item.store.name}</Link>{" "}
                · {distance(item.distanceKm)}
              </p>
              <p>
                {item.sellableStock <= item.lowStockThreshold
                  ? `Only ${item.sellableStock} packages available`
                  : "In stock"}{" "}
                · Minimum {item.minimumOrderQuantity}
              </p>
              <div className="market-card-actions">
                <Purchase
                  key={line ? `${line.id}-${line.quantity}` : item.id}
                  id={item.id}
                  itemId={line?.id}
                  min={item.minimumOrderQuantity}
                  max={maximum(item)}
                  current={line?.quantity}
                  price={item.sellingPrice.toFixed(2)}
                  delivery={item.deliveryCost.toFixed(2)}
                />
                <SaveProduct id={item.id} saved={saves.has(item.id)} />
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}
async function Recent({
  userId,
  point,
  exclude,
}: {
  userId: string;
  point: Location | null;
  exclude?: string;
}) {
  if (!point) return null;
  const rows = await db.marketplaceView.findMany({
    where: { userId, storeProductId: exclude ? { not: exclude } : undefined },
    take: 6,
    orderBy: { viewedAt: "desc" },
    select: { storeProductId: true },
  });
  const ids = rows.map((row) => row.storeProductId);
  const { items } = await marketProducts(
    point,
    { pageSize: "6" },
    { listingIds: ids },
  );
  return (
    items.length > 0 && (
      <section id="recently-viewed" className="page-stack">
        <SectionTitle title="Recently viewed" />
        <ProductGrid
          userId={userId}
          items={ids.flatMap((id) => items.filter((item) => item.id === id))}
        />
      </section>
    )
  );
}
export async function MarketplaceHome() {
  const user = await dashboardUser("SHOPKEEPER");
  const { address, point, radius } = await marketplaceLocation(user.id);
  const [categories, stores, offers] = await Promise.all([
    marketCategories(),
    marketStores(point, { pageSize: "4" }),
    marketProducts(point, { pageSize: "8" }),
  ]);
  return (
    <div className="market-page">
      <section className="market-banner">
        <div>
          <p className="market-kicker">
            <MapPin size={16} />{" "}
            {address
              ? `${address.village || address.city || address.district} · ${address.postalCode} · ${radius} km radius`
              : "Choose a delivery location"}
          </p>
          <h1>Restock your shop, closer to home.</h1>
          <p>
            Browse nearby wholesalers for the products your customers reach for
            every day.
          </p>
          <Cta href={`${base}/stores`}>
            Browse nearby stores <ArrowRight size={17} />
          </Cta>
        </div>
        <div className="market-banner-visual" aria-hidden="true">
          <PackageOpen />
          <Truck />
          <StoreIcon />
        </div>
      </section>
      {!point && <PromptLocation />}
      <section className="page-stack">
        <SectionTitle title="Shop by category" href={`${base}/products`} />
        <div className="market-category-grid">
          {categories
            .filter((item) => !item.parentId)
            .map((item) => (
              <Link key={item.id} href={`${base}/categories/${item.slug}`}>
                <TradeImage url={item.imageUrl} alt="" />
                <strong>{item.name}</strong>
              </Link>
            ))}
        </div>
      </section>
      <section className="page-stack">
        <SectionTitle title="Nearby wholesale stores" href={`${base}/stores`} />
        {stores.items.length > 0 ? (
          <div className="market-store-grid">
            {stores.items.map((store) => (
              <StoreCard key={store.id} store={store} />
            ))}
          </div>
        ) : (
          point && (
            <Empty>
              No wholesale stores found within your selected radius. Change your
              location or radius in the header.
            </Empty>
          )
        )}
      </section>
      {point && (
        <section className="page-stack">
          <SectionTitle
            title="Products from nearby stores"
            href={`${base}/products`}
          />
          <ProductGrid items={offers.items} userId={user.id} />
        </section>
      )}
      <Recent userId={user.id} point={point} />
      <section className="panel market-restock">
        <h2>Quick restocking</h2>
        <Link href={`${base}/wishlist`}>
          <Heart size={18} /> Saved products
        </Link>
        <Link href={`${base}/cart`}>
          <ShoppingCart size={18} /> Shopping cart
        </Link>
        <Link href={`${base}/products?recent=1`}>Recently viewed</Link>
      </section>
    </div>
  );
}
function FormSelect({
  label,
  name,
  query,
  options,
}: {
  label: string;
  name: string;
  query: Query;
  options: readonly (readonly [string, string])[];
}) {
  return (
    <label>
      {label}
      <select name={name} defaultValue={queryValue(query, name)}>
        <option value="">All</option>
        {options.map(([value, label]) => (
          <option key={value} value={value}>
            {label}
          </option>
        ))}
      </select>
    </label>
  );
}
const productSort = [
  ["", "Relevance"],
  ["price", "Lowest wholesale price"],
  ["total", "Lowest total estimate"],
  ["highest", "Highest wholesale price"],
  ["nearest", "Nearest store"],
  ["name", "Product name"],
] as const;
async function ProductFilters({
  query,
  path,
  category,
  point,
  withinStore = false,
}: {
  query: Query;
  path: string;
  category?: string;
  point: Location | null;
  withinStore?: boolean;
}) {
  const [categories, brands, stores] = await Promise.all([
    marketCategories(),
    db.brand.findMany({
      where: { isActive: true },
      orderBy: { name: "asc" },
      select: { id: true, name: true },
      take: 100,
    }),
    withinStore
      ? []
      : marketStores(point, { pageSize: "100" }).then((result) => result.items),
  ]);
  return (
    <form
      className="panel trade-filters market-filters"
      action={path}
      method="get"
    >
      {queryValue(query, "equivalent") && (
        <input
          type="hidden"
          name="equivalent"
          value={queryValue(query, "equivalent")}
        />
      )}
      <label>
        Search products
        <input
          name="q"
          type="search"
          defaultValue={queryValue(query, "q")}
          maxLength={150}
          placeholder="Name, brand, SKU or barcode"
        />
      </label>
      {!category && (
        <FormSelect
          name="category"
          label="Category"
          query={query}
          options={categories.map((item) => [item.slug, item.name])}
        />
      )}
      <FormSelect
        name="brand"
        label="Brand"
        query={query}
        options={brands.map((item) => [item.id, item.name])}
      />
      {!withinStore && (
        <FormSelect
          name="store"
          label="Store"
          query={query}
          options={stores.map((item) => [item.id, item.name])}
        />
      )}
      <FormSelect
        name="pack"
        label="Packaging"
        query={query}
        options={Object.values(PackagingType).map((value) => [
          value,
          value.toLowerCase(),
        ])}
      />
      <FormSelect
        name="availability"
        label="Availability"
        query={query}
        options={[["low", "Low stock"]]}
      />
      <label>
        Sort
        <select name="sort" defaultValue={queryValue(query, "sort")}>
          {productSort.map(([value, label]) => (
            <option key={label} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <details className="market-more-filters">
        <summary>More filters</summary>
        <div>
          {(
            [
              ["min", "Minimum price (₹)"],
              ["max", "Maximum price (₹)"],
              ["packages", "Items per package"],
              ["orderLimit", "Maximum minimum order"],
              ["distance", "Maximum distance (km)"],
            ] as const
          ).map(([name, label]) => (
            <label key={name}>
              {label}
              <input
                name={name}
                inputMode="decimal"
                defaultValue={queryValue(query, name)}
              />
            </label>
          ))}
        </div>
      </details>
      <button className="button button-primary" type="submit">
        Apply filters
      </button>
      <Link href={path}>Clear</Link>
    </form>
  );
}
export async function MarketplaceProducts({
  query,
  category,
  search = false,
}: {
  query: Query;
  category?: string;
  search?: boolean;
}) {
  const user = await dashboardUser("SHOPKEEPER");
  const { point } = await marketplaceLocation(user.id);
  const chosen = category
    ? (await marketCategories()).find((item) => item.slug === category)
    : undefined;
  if (category && !chosen) notFound();
  if (queryValue(query, "recent") === "1")
    return (
      <div className="market-page">
        <Heading title="Recently viewed products" />
        <Recent userId={user.id} point={point} />
        <Cta href={`${base}/products`} outline>
          Explore products
        </Cta>
      </div>
    );
  const path = category
    ? `${base}/categories/${category}`
    : search
      ? `${base}/search`
      : `${base}/products`;
  const filters = category ? { ...query, category } : query;
  const products = await marketProducts(point, filters);
  const q = queryValue(query, "q");
  const title =
    chosen?.name ??
    (queryValue(query, "equivalent")
      ? "Compare nearby sellers"
      : search && q
        ? `Search results for “${q}”`
        : "Explore products");
  return (
    <div className="market-page">
      <Heading
        title={title}
        description={
          point
            ? `${products.pagination.totalItems} listings from ${products.storeCount} nearby stores`
            : undefined
        }
      />
      {point ? (
        <>
          <ProductFilters
            point={point}
            query={filters}
            path={path}
            category={category}
          />
          <ProductGrid items={products.items} userId={user.id} />
          <PageLinks result={products.pagination} query={query} path={path} />
        </>
      ) : (
        <PromptLocation />
      )}
    </div>
  );
}
export async function MarketplaceStores({
  query,
  slug,
}: {
  query: Query;
  slug?: string;
}) {
  const user = await dashboardUser("SHOPKEEPER");
  const { point, radius } = await marketplaceLocation(user.id);
  if (slug) {
    const store = await marketStore(point, slug);
    if (!store)
      return (
        <div className="market-page">
          <Heading title="Store unavailable" />
          <Empty>
            This store is closed, outside your search area, or no longer
            available. <Link href={`${base}/stores`}>Browse nearby stores</Link>
          </Empty>
        </div>
      );
    const [products, cart] = await Promise.all([
      marketProducts(point, query, { storeId: store.id }),
      validateCart(user),
    ]);
    const group = cart.groups.find((group) => group.store.id === store.id);
    return (
      <div className="market-page">
        <section className="panel market-store-hero">
          {store.coverImageUrl && (
            <TradeImage url={store.coverImageUrl} alt="" variant="cover" />
          )}
          <div className="trade-line">
            <TradeImage url={store.logoUrl} alt="" />
            <div>
              <h1>{store.name}</h1>
              <p>
                {[
                  store.addressLine1,
                  store.village,
                  store.city,
                  store.district,
                  store.postalCode,
                ]
                  .filter(Boolean)
                  .join(", ")}{" "}
                · {distance(store.distanceKm)}
              </p>
              <div className="actions">
                <Badge value="VERIFIED" />
                <Badge
                  value={store.open ? "OPEN_NOW" : "OUTSIDE_BUSINESS_HOURS"}
                />
              </div>
            </div>
          </div>
          <p>
            Minimum order {rupees(store.minimumOrderAmount)} ·{" "}
            {store.availableProducts} available listings
          </p>
        </section>
        <PublishedReviews kind="STORE" subjectId={store.id} />
        <nav className="trade-tabs" aria-label="Store sections">
          <a href="#products">All products</a>
          <a href="#categories">Categories</a>
          <a href="#about-store">About store</a>
        </nav>
        {group && (
          <section className="panel trade-line">
            <strong>Your cart from this store</strong>
            <span>
              {group.items.length} listings ·{" "}
              {group.items.reduce((sum, item) => sum + item.quantity, 0)}{" "}
              packages · {rupees(group.pricing.products)} product subtotal
            </span>
            <Cta href={`${base}/cart`} outline>
              View cart
            </Cta>
          </section>
        )}
        <section id="categories" className="panel">
          <h2>Categories</h2>
          <p>{store.categories.join(" · ") || "No products available."}</p>
        </section>
        <section id="products" className="page-stack">
          <h2>Store products</h2>
          <ProductFilters
            query={query}
            path={storeUrl(slug)}
            point={point}
            withinStore
          />
          <ProductGrid items={products.items} userId={user.id} />
          <PageLinks
            result={products.pagination}
            query={query}
            path={storeUrl(slug)}
          />
        </section>
        <section id="about-store" className="panel">
          <h2>About this store</h2>
          {store.description && <p>{store.description}</p>}
          <h3>Operating hours · Asia/Kolkata</h3>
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
    );
  }
  const [stores, categories] = await Promise.all([
    marketStores(point, query),
    marketCategories(),
  ]);
  const map = queryValue(query, "view") === "map";
  const params = new URLSearchParams(
    Object.entries(query).filter(
      (pair): pair is [string, string] => typeof pair[1] === "string",
    ),
  );
  params.set("view", map ? "list" : "map");
  return (
    <div className="market-page">
      <Heading
        title="Nearby wholesale stores"
        description={
          point
            ? `${stores.pagination.totalItems} stores within ${radius} km. Distances are approximate straight-line distances.`
            : undefined
        }
      >
        {point && (
          <Cta href={`${base}/stores?${params}`} outline>
            {map ? "List view" : "Map view"}
          </Cta>
        )}
      </Heading>
      {!point ? (
        <PromptLocation />
      ) : (
        <>
          <form
            className="panel trade-filters market-filters"
            action={`${base}/stores`}
            method="get"
          >
            {map && <input type="hidden" name="view" value="map" />}
            <label>
              Store name or locality
              <input
                name="q"
                type="search"
                defaultValue={queryValue(query, "q")}
                maxLength={150}
              />
            </label>
            <FormSelect
              query={query}
              name="category"
              label="Category"
              options={categories.map((item) => [item.slug, item.name])}
            />
            <FormSelect
              query={query}
              name="open"
              label="Operating hours"
              options={[["yes", "Open now"]]}
            />
            <label>
              Maximum store minimum (₹)
              <input
                name="minimum"
                inputMode="decimal"
                defaultValue={queryValue(query, "minimum")}
              />
            </label>
            <label>
              Sort
              <select name="sort" defaultValue={queryValue(query, "sort")}>
                <option value="">Nearest first</option>
                <option value="name">Store name</option>
                <option value="products">Most available products</option>
                <option value="minimum">Lowest minimum</option>
              </select>
            </label>
            <button className="button button-primary" type="submit">
              Apply filters
            </button>
            <Link href={`${base}/stores`}>Retry search</Link>
          </form>
          {map && (
            <DiscoveryMap
              latitude={point.latitude}
              longitude={point.longitude}
              radius={radius}
              stores={stores.items.map(
                ({
                  id,
                  name,
                  slug,
                  latitude,
                  longitude,
                  distanceKm,
                  open,
                }) => ({
                  id,
                  name,
                  slug,
                  latitude,
                  longitude,
                  distanceKm,
                  open,
                }),
              )}
            />
          )}
          {stores.items.length ? (
            <div className="market-store-grid">
              {stores.items.map((store) => (
                <StoreCard key={store.id} store={store} />
              ))}
            </div>
          ) : (
            <Empty>
              No wholesale stores found within your selected radius. Use Change
              location in the header to choose another address or increase the
              radius.
            </Empty>
          )}
          <PageLinks result={stores.pagination} query={query} />
        </>
      )}
    </div>
  );
}
export async function MarketplaceProduct({ id }: { id: string }) {
  const user = await dashboardUser("SHOPKEEPER");
  if (!idSchema.safeParse(id).success) notFound();
  const { point } = await marketplaceLocation(user.id);
  const item = await marketProduct(point, id);
  if (!item)
    return (
      <div className="market-page">
        <Heading title="Product unavailable" />
        <Empty>
          This listing is outside your search area or no longer available.{" "}
          <Link href={`${base}/products`}>Explore available products</Link>
        </Empty>
      </div>
    );
  const { product } = item;
  const [alternatives, related, saved] = await Promise.all([
    alternativeOffers(point, id, { pageSize: "8" }),
    marketProducts(
      point,
      { category: product.category.slug, pageSize: "4" },
      { exclude: id },
    ),
    db.wishlistItem.findUnique({
      where: { userId_storeProductId: { userId: user.id, storeProductId: id } },
      select: { id: true },
    }),
  ]);
  return (
    <div className="market-page">
      <ViewedProduct id={id} />
      <nav className="market-breadcrumb">
        <Link href={`${base}/products`}>Products</Link>
        <Link href={`${base}/categories/${product.category.slug}`}>
          {product.category.name}
        </Link>
      </nav>
      <section className="panel market-product-detail">
        <div className="market-gallery">
          {product.images.length ? (
            product.images.map((image) => (
              <TradeImage
                key={image.imageUrl}
                url={image.imageUrl}
                alt={image.altText ?? product.name}
                variant="cover"
              />
            ))
          ) : (
            <TradeImage alt="" variant="cover" />
          )}
        </div>
        <div className="page-stack">
          <h1>{product.name}</h1>
          <p>
            {product.brand?.name ? `${product.brand.name} · ` : ""}
            {packageText(product)}
          </p>
          <p>{product.description}</p>
          <p>
            <strong className="market-price">
              {rupees(item.sellingPrice)}
            </strong>{" "}
            per package · Delivery {rupees(item.deliveryCost)}
          </p>
          <p>
            {item.sellableStock} sellable packages · Minimum{" "}
            {item.minimumOrderQuantity}
          </p>
          <Purchase
            id={id}
            min={item.minimumOrderQuantity}
            max={maximum(item)}
            detail
            price={item.sellingPrice.toFixed(2)}
            delivery={item.deliveryCost.toFixed(2)}
          />
          <SaveProduct id={id} saved={!!saved} />
        </div>
        <aside className="panel page-stack">
          <h2>{item.store.name}</h2>
          <Badge value="VERIFIED" />
          <p>{distance(item.distanceKm)}</p>
          <p>Minimum store order {rupees(item.store.minimumOrderAmount)}</p>
          <Cta href={storeUrl(item.store.slug)} outline>
            View store
          </Cta>
        </aside>
      </section>
      <PublishedReviews kind="PRODUCT" subjectId={product.id} />
      <section className="panel">
        <h2>Package specifications</h2>
        <dl className="trade-details">
          <div>
            <dt>SKU</dt>
            <dd>{product.sku}</dd>
          </div>
          <div>
            <dt>Packaging</dt>
            <dd>{packageText(product)}</dd>
          </div>
          {product.netWeightGrams && (
            <div>
              <dt>Net weight</dt>
              <dd>{product.netWeightGrams.toString()} g</dd>
            </div>
          )}
          {product.lengthCm && product.widthCm && product.heightCm && (
            <div>
              <dt>Dimensions</dt>
              <dd>
                {product.lengthCm.toString()} × {product.widthCm.toString()} ×{" "}
                {product.heightCm.toString()} cm
              </dd>
            </div>
          )}
          {product.mrp && (
            <div>
              <dt>Package MRP</dt>
              <dd>{rupees(product.mrp)}</dd>
            </div>
          )}
        </dl>
      </section>
      <section className="page-stack">
        <SectionTitle
          title="Other nearby sellers"
          href={alternativeUrl(item.productId)}
          link="Compare all"
        />
        {!alternatives.items.length ? (
          <Empty>
            No other eligible stores currently sell this exact package.
          </Empty>
        ) : (
          <ul className="trade-records">
            {alternatives.items.map((offer) => (
              <li className="panel market-compare" key={offer.id}>
                <div>
                  <strong>{offer.store.name}</strong>
                  <p>
                    {distance(offer.distanceKm)} · Minimum{" "}
                    {offer.minimumOrderQuantity} · In stock
                  </p>
                </div>
                <dl className="trade-details">
                  <div>
                    <dt>Price</dt>
                    <dd>{rupees(offer.sellingPrice)}</dd>
                  </div>
                  <div>
                    <dt>Delivery</dt>
                    <dd>{rupees(offer.deliveryCost)}</dd>
                  </div>
                  <div>
                    <dt>Total / package</dt>
                    <dd>
                      {rupees(offer.sellingPrice.plus(offer.deliveryCost))}
                    </dd>
                  </div>
                </dl>
                <Cta href={productUrl(offer.id)} outline>
                  View listing
                </Cta>
              </li>
            ))}
          </ul>
        )}
      </section>
      <section className="page-stack">
        <SectionTitle title="Related products" />
        <ProductGrid userId={user.id} items={related.items} />
      </section>
      <Recent userId={user.id} point={point} exclude={id} />
    </div>
  );
}
