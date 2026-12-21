import Link from "next/link";
import { notFound } from "next/navigation";
import { PackagingType, ProductUnit } from "@prisma/client";
import { dashboardUser } from "@/lib/authorization";
import { db } from "@/lib/db";
import {
  idSchema,
  pageQuery,
  pagination,
  queryValue,
  slugify,
  type Query,
} from "@/lib/trade";
import { formatDate } from "@/lib/utils";
import { adminStore, listStores } from "@/modules/stores/repository";
import { catalog, catalogOptions } from "@/modules/catalog/repository";
import { getDefaultProductDeliveryCost } from "@/modules/delivery-pricing/service";
import { productRequests } from "@/modules/product-requests/service";
import { uploadsEnabled } from "@/modules/storage/service";
import { DashboardSection } from "@/components/layout/dashboard-pages";
import {
  Badge,
  Cta,
  Empty,
  Filters,
  Heading,
  packageText,
  PageLinks,
  rupees,
  TradeImage,
} from "./common";
import { FixedAction, ImageControl } from "./forms";
import {
  CatalogEntityForm,
  CostForm,
  ProductEditor,
  ReviewRequestForm,
  ReviewStoreForm,
} from "./operations";
import {
  requestFilter,
  StoreFilters,
  StoreLocation,
  taxonFilters,
} from "./seller-pages";

const stores = "/admin/stores";
const catalogPath = "/admin/catalog";
function routeId(value: string) {
  const result = idSchema.safeParse(value);
  if (!result.success) notFound();
  return result.data;
}
export async function AdminStorePages({
  parts,
  query,
}: {
  parts: string[];
  query: Query;
}) {
  await dashboardUser("ADMIN");
  const [first] = parts;
  if (parts.length > 1) notFound();
  if (!first) {
    const { items, pagination } = await listStores(query);
    return (
      <div className="page-stack">
        <Heading
          title="Store verification"
          description="Review wholesale stores and their operating status."
        />
        <StoreFilters query={query} />
        {!items.length && <Empty>No wholesale stores match this view.</Empty>}
        <ul className="trade-records">
          {items.map((store) => (
            <li className="panel trade-line" key={store.id}>
              <TradeImage url={store.logoUrl} alt="" />
              <div>
                <Link href={`${stores}/${store.id}`}>
                  <strong>{store.name}</strong>
                </Link>
                <p>
                  {store.village || store.city || store.district}, {store.state}
                </p>
              </div>
              <Badge value={store.verificationStatus} />
              <Badge value={store.status} />
              <Cta href={`${stores}/${store.id}`} outline>
                Review
              </Cta>
            </li>
          ))}
        </ul>
        <PageLinks result={pagination} query={query} />
      </div>
    );
  }
  const id = routeId(first);
  if (!(await db.store.findUnique({ where: { id }, select: { id: true } })))
    notFound();
  const store = await adminStore(id);
  const verified =
    store.owner.status === "ACTIVE" &&
    store.owner.wholesaler?.verificationStatus === "VERIFIED";
  return (
    <div className="page-stack">
      <Heading title={store.name} description={store.description ?? undefined}>
        <Cta href={stores} outline>
          All stores
        </Cta>
      </Heading>
      <section className="panel page-stack">
        {store.coverImageUrl && (
          <TradeImage url={store.coverImageUrl} alt="" variant="cover" />
        )}
        <div className="actions">
          {store.logoUrl && <TradeImage url={store.logoUrl} alt="Store logo" />}
          <Badge value={store.verificationStatus} />
          <Badge value={store.status} />
        </div>
        <dl className="trade-details">
          <div>
            <dt>Wholesaler</dt>
            <dd>{store.owner.name}</dd>
          </div>
          <div>
            <dt>Owner verification</dt>
            <dd>
              <Badge
                value={store.owner.wholesaler?.verificationStatus ?? "PENDING"}
              />
            </dd>
          </div>
          <div>
            <dt>Contact</dt>
            <dd>
              {store.contactName} · {store.contactPhone} · {store.contactEmail}
            </dd>
          </div>
          <div>
            <dt>GSTIN</dt>
            <dd>{store.gstNumber || "—"}</dd>
          </div>
          <div>
            <dt>Business licence</dt>
            <dd>{store.businessLicenseNumber || "—"}</dd>
          </div>
          <div>
            <dt>Minimum order</dt>
            <dd>{rupees(store.minimumOrderAmount)}</dd>
          </div>
        </dl>
        {!verified &&
          (store.owner.wholesaler?.onboardingCompleted &&
          ["ACTIVE", "PENDING_VERIFICATION"].includes(store.owner.status) ? (
            <FixedAction
              operation="wholesaler-verify"
              ids={[store.ownerId]}
              submit="Verify wholesaler account"
              confirm="Verify the wholesaler account independently of this store?"
            />
          ) : (
            <p className="notice">
              The wholesaler needs to complete business onboarding and have an
              eligible account before verification.
            </p>
          ))}
        {store.rejectionReason && (
          <p className="notice error">
            Rejection reason: {store.rejectionReason}
          </p>
        )}
        <div className="actions">
          {store.verificationStatus === "PENDING" && verified && (
            <FixedAction
              operation="store-review"
              ids={[id]}
              input={{ operation: "APPROVE" }}
              submit="Approve store"
              confirm="Approve and open this wholesale store?"
            />
          )}
          {store.verificationStatus === "VERIFIED" &&
            store.status !== "SUSPENDED" && (
              <FixedAction
                operation="store-review"
                ids={[id]}
                input={{ operation: "SUSPEND" }}
                submit="Suspend store"
                confirm="Suspend this store and notify the wholesaler?"
              />
            )}
          {store.status === "SUSPENDED" && verified && (
            <FixedAction
              operation="store-review"
              ids={[id]}
              input={{ operation: "REACTIVATE" }}
              submit="Reactivate store"
              confirm="Reactivate this approved store?"
            />
          )}
        </div>
        {store.verificationStatus === "PENDING" && <ReviewStoreForm id={id} />}
      </section>
      <StoreLocation store={store} />
    </div>
  );
}
export async function AdminCatalogPages({
  parts,
  query,
}: {
  parts: string[];
  query: Query;
}) {
  await dashboardUser("ADMIN");
  const [section, id, operation] = parts;
  if (!section)
    return (
      <div className="page-stack">
        <Heading title="Product catalog" />
        <div className="trade-card-grid">
          {[
            ["categories", "Categories"],
            ["brands", "Brands"],
            ["products", "Master products"],
            ["product-requests", "Product requests"],
          ].map(([path, title]) => (
            <section className="panel" key={path}>
              <h2>{title}</h2>
              <p>
                <Cta outline href={`${catalogPath}/${path}`}>
                  Manage {title.toLowerCase()}
                </Cta>
              </p>
            </section>
          ))}
        </div>
      </div>
    );
  if ((section === "categories" || section === "brands") && !id)
    return (
      <Taxonomy
        query={query}
        kind={section === "categories" ? "category" : "brand"}
      />
    );
  if (section === "products") {
    if (!id) return <Products query={query} />;
    if (id === "new" && !operation) return <ProductFormPage query={query} />;
    if (operation === "edit" && parts.length === 3)
      return <ProductFormPage id={routeId(id)} query={query} />;
  }
  if (section === "product-requests" && !operation)
    return <AdminRequests id={id ? routeId(id) : undefined} query={query} />;
  notFound();
}

async function Taxonomy({
  kind,
  query,
}: {
  kind: "category" | "brand";
  query: Query;
}) {
  const category = kind === "category";
  const path = `${catalogPath}/${category ? "categories" : "brands"}`;
  const { q, page, pageSize, skip } = pageQuery(query);
  const edit = idSchema.safeParse(queryValue(query, "edit")).data;
  const where = q
    ? { name: { contains: q, mode: "insensitive" as const } }
    : {};
  const [items, total, record, { categories }] = await Promise.all([
    category
      ? db.category.findMany({
          where,
          skip,
          take: pageSize,
          orderBy: [{ name: "asc" }, { id: "asc" }],
          include: { parent: { select: { name: true } } },
        })
      : db.brand.findMany({
          where,
          skip,
          take: pageSize,
          orderBy: [{ name: "asc" }, { id: "asc" }],
        }),
    category ? db.category.count({ where }) : db.brand.count({ where }),
    edit
      ? category
        ? db.category.findUnique({ where: { id: edit } })
        : db.brand.findUnique({ where: { id: edit } })
      : null,
    catalogOptions(true),
  ]);
  if (edit && !record) notFound();
  const fields = [
    { name: "name", label: "Name", value: record?.name },
    { name: "slug", label: "Slug", value: record?.slug },
    {
      name: "description",
      label: "Description",
      optional: true,
      type: "textarea",
      value: record?.description,
    },
    ...(category
      ? [
          {
            name: "parentId",
            label: "Parent category",
            optional: true,
            value: record && "parentId" in record ? record.parentId : null,
            options: categories
              .filter((row) => row.id !== edit)
              .map(({ id, name }) => [id, name] as const),
          },
          {
            name: "displayOrder",
            label: "Display order",
            type: "number",
            min: 0,
            value: record && "displayOrder" in record ? record.displayOrder : 0,
          },
        ]
      : []),
  ];
  const image =
    record && ("imageUrl" in record ? record.imageUrl : record.logoUrl);
  return (
    <div className="page-stack">
      <Heading title={category ? "Categories" : "Brands"}>
        <Cta href={catalogPath} outline>
          Catalog
        </Cta>
        {record && <Cta href={path}>Create {kind}</Cta>}
      </Heading>
      <section className="panel">
        <h2>{record ? `Edit ${record.name}` : `Create ${kind}`}</h2>
        <CatalogEntityForm
          key={edit ?? "new"}
          kind={kind}
          id={edit}
          fields={fields}
          active={record?.isActive ?? true}
        />
      </section>
      {record && (
        <ImageControl
          kind={kind}
          id={record.id}
          title={category ? "Category image" : "Brand logo"}
          enabled={uploadsEnabled()}
          images={image ? [{ url: image }] : []}
        />
      )}
      <Filters query={query} filters={[]} keep={["edit"]} path={path} />
      {!items.length && (
        <Empty>No {category ? "categories" : "brands"} match this view.</Empty>
      )}
      <ul className="trade-records">
        {items.map((item) => (
          <li className="panel trade-line" key={item.id}>
            <TradeImage
              url={"imageUrl" in item ? item.imageUrl : item.logoUrl}
              alt=""
            />
            <div>
              <strong>{item.name}</strong>
              <p>
                {"parent" in item && item.parent
                  ? `${item.parent.name} / `
                  : ""}
                {item.slug}
              </p>
            </div>
            <Badge value={item.isActive ? "ACTIVE" : "INACTIVE"} />
            <Cta href={`${path}?edit=${item.id}`} outline>
              Edit
            </Cta>
          </li>
        ))}
      </ul>
      <PageLinks result={pagination(page, pageSize, total)} query={query} />
    </div>
  );
}
async function Products({ query }: { query: Query }) {
  const [{ items, pagination }, filters] = await Promise.all([
    catalog(query, true),
    taxonFilters(true),
  ]);
  return (
    <div className="page-stack">
      <Heading
        title="Master products"
        description="Manage shared sellable packages and catalog details."
      >
        <Cta href={`${catalogPath}/products/new`}>New product</Cta>
      </Heading>
      <Filters
        query={query}
        filters={[
          ...filters,
          {
            name: "sort",
            label: "Sort",
            options: [
              ["newest", "Newest"],
              ["oldest", "Oldest"],
            ],
          },
        ]}
        placeholder="Product name, SKU or barcode"
      />
      {!items.length && <Empty>No catalog products match this view.</Empty>}
      <ul className="trade-records">
        {items.map((item) => (
          <li className="panel trade-line" key={item.id}>
            <TradeImage
              url={item.images[0]?.imageUrl}
              alt={item.images[0]?.altText ?? ""}
            />
            <div>
              <strong>{item.name}</strong>
              <p>
                {item.sku} · {packageText(item)} · {item.category.name}
              </p>
            </div>
            <Badge value={item.isActive ? "ACTIVE" : "INACTIVE"} />
            <span>{item._count.listings} listings</span>
            <Cta href={`${catalogPath}/products/${item.id}/edit`} outline>
              Edit product
            </Cta>
          </li>
        ))}
      </ul>
      <PageLinks result={pagination} query={query} />
    </div>
  );
}
async function ProductFormPage({ id, query }: { id?: string; query: Query }) {
  const requestId = !id
    ? idSchema.safeParse(queryValue(query, "request")).data
    : undefined;
  const [options, item, request] = await Promise.all([
    catalogOptions(true),
    id
      ? db.masterProduct.findUnique({
          where: { id },
          include: {
            images: {
              orderBy: [{ isPrimary: "desc" }, { displayOrder: "asc" }],
            },
          },
        })
      : null,
    requestId
      ? db.productRequest.findUnique({
          where: { id: requestId, status: "PENDING" },
        })
      : null,
  ]);
  if ((id && !item) || (requestId && !request)) notFound();
  const initial = {
    name: item?.name ?? request?.productName ?? "",
    slug: item?.slug ?? (request ? slugify(request.productName) : ""),
    sku: item?.sku ?? "",
    description: item?.description ?? request?.description ?? "",
    categoryId: item?.categoryId ?? request?.suggestedCategoryId ?? "",
    brandId: item?.brandId ?? "",
    barcode: item?.barcode ?? request?.barcode ?? "",
    hsnCode: item?.hsnCode ?? "",
    baseUnit: item?.baseUnit ?? "PIECE",
    unitQuantity:
      item?.unitQuantity.toString() ?? request?.unitQuantity?.toString() ?? "1",
    packagingType: item?.packagingType ?? "SINGLE",
    unitsPerPackage: item?.unitsPerPackage ?? request?.unitsPerPackage ?? 1,
    netWeightGrams:
      item?.netWeightGrams?.toString() ??
      request?.weightGrams?.toString() ??
      "",
    grossWeightGrams: item?.grossWeightGrams?.toString() ?? "",
    lengthCm: item?.lengthCm?.toString() ?? "",
    widthCm: item?.widthCm?.toString() ?? "",
    heightCm: item?.heightCm?.toString() ?? "",
    mrp: item?.mrp?.toFixed(2) ?? "",
    taxRate: item?.taxRate?.toString() ?? "",
    active: item?.isActive === false ? "no" : "yes",
  };
  return (
    <div className="page-stack">
      <Heading
        title={
          item
            ? "Edit master product"
            : request
              ? "Create product from request"
              : "New master product"
        }
      >
        <Cta href={`${catalogPath}/products`} outline>
          All products
        </Cta>
      </Heading>
      {request && (
        <p className="notice">
          Requested packaging: {request.packagingDetails}. Check for an
          equivalent catalog package before creating one.
        </p>
      )}
      <section className="panel">
        <ProductEditor
          id={id}
          requestId={requestId}
          initial={initial}
          {...options}
          units={Object.values(ProductUnit)}
          packaging={Object.values(PackagingType)}
        />
      </section>
      {item && (
        <>
          <ImageControl
            kind="product"
            id={item.id}
            title="Product gallery"
            enabled={uploadsEnabled()}
            images={item.images.map((image) => ({
              url: image.imageUrl,
              alt: image.altText,
              primary: image.isPrimary,
            }))}
          />
          <Cta
            href={`/admin/delivery-costs?q=${encodeURIComponent(item.sku)}`}
            outline
          >
            Manage delivery charge
          </Cta>
        </>
      )}
    </div>
  );
}
async function AdminRequests({ id, query }: { id?: string; query: Query }) {
  const path = `${catalogPath}/product-requests`;
  if (id) {
    const item = await db.productRequest.findUnique({
      where: { id },
      include: {
        store: { select: { name: true } },
        suggestedCategory: { select: { name: true } },
        approvedProduct: { select: { sku: true } },
      },
    });
    if (!item) notFound();
    return (
      <div className="page-stack">
        <Heading title={item.productName} description={item.store.name}>
          <Cta href={path} outline>
            All requests
          </Cta>
        </Heading>
        <section className="panel page-stack">
          <div>
            <Badge value={item.status} />
          </div>
          {item.imageUrl && (
            <TradeImage
              url={item.imageUrl}
              alt={item.productName}
              variant="cover"
            />
          )}
          <dl className="trade-details">
            <div>
              <dt>Package</dt>
              <dd>{item.packagingDetails}</dd>
            </div>
            <div>
              <dt>Barcode</dt>
              <dd>{item.barcode ?? "—"}</dd>
            </div>
            <div>
              <dt>Suggested category</dt>
              <dd>{item.suggestedCategory?.name ?? "—"}</dd>
            </div>
            <div>
              <dt>Suggested brand</dt>
              <dd>{item.suggestedBrandName ?? "—"}</dd>
            </div>
            <div>
              <dt>Quantity per item</dt>
              <dd>{item.unitQuantity?.toString() ?? "—"}</dd>
            </div>
            <div>
              <dt>Items per package</dt>
              <dd>{item.unitsPerPackage ?? "—"}</dd>
            </div>
            <div>
              <dt>Package weight</dt>
              <dd>
                {item.weightGrams ? `${item.weightGrams.toString()} g` : "—"}
              </dd>
            </div>
          </dl>
          {item.description && <p>{item.description}</p>}
          {item.adminRemarks && <p>{item.adminRemarks}</p>}
          {item.approvedProduct && (
            <p>
              Approved SKU <strong>{item.approvedProduct.sku}</strong>
            </p>
          )}
        </section>
        {item.status === "PENDING" && (
          <>
            <div className="actions">
              <Cta
                href={`${catalogPath}/products?q=${encodeURIComponent(item.barcode ?? item.productName)}`}
                outline
              >
                Search for an equivalent package
              </Cta>
              <Cta href={`${catalogPath}/products/new?request=${item.id}`}>
                Create a new master product
              </Cta>
            </div>
            <div className="trade-card-grid">
              <section className="panel">
                <h2>Link existing product</h2>
                <ReviewRequestForm id={id} />
              </section>
              <section className="panel">
                <h2>Reject request</h2>
                <ReviewRequestForm id={id} reject />
              </section>
            </div>
          </>
        )}
      </div>
    );
  }
  const { items, pagination } = await productRequests(query);
  return (
    <div className="page-stack">
      <Heading title="Product requests" />
      <Filters query={query} filters={[requestFilter]} />
      {!items.length && <Empty>No product requests match this view.</Empty>}
      <ul className="trade-records">
        {items.map((item) => (
          <li className="panel trade-line" key={item.id}>
            <TradeImage url={item.imageUrl} alt="" />
            <div>
              <strong>{item.productName}</strong>
              <p>
                {item.packagingDetails} · {item.store.name}
              </p>
            </div>
            <Badge value={item.status} />
            <span>{formatDate(item.createdAt)}</span>
            <Cta href={`${path}/${item.id}`} outline>
              Review request
            </Cta>
          </li>
        ))}
      </ul>
      <PageLinks result={pagination} query={query} />
    </div>
  );
}

async function DefaultCostPanel() {
  const [cost, affected] = await Promise.all([
    getDefaultProductDeliveryCost(),
    db.storeProduct.count({ where: { product: { deliveryCost: null } } }),
  ]);
  return (
    <section className="panel page-stack">
      <h2>Platform default</h2>
      <p>
        Current cost <strong>{rupees(cost)}</strong> per package · {affected}{" "}
        listings use the default
      </p>
      <CostForm
        key={cost.toFixed(2)}
        current={cost.toFixed(2)}
        affected={affected}
      />
    </section>
  );
}
export async function AdminDefaultSettings() {
  await dashboardUser("ADMIN");
  return (
    <div className="page-stack">
      <DashboardSection role="ADMIN" section="settings" />
      <DefaultCostPanel />
    </div>
  );
}
export async function AdminCosts({ query }: { query: Query }) {
  await dashboardUser("ADMIN");
  const [{ items, pagination }, filters, defaultCost] = await Promise.all([
    catalog(query, true),
    taxonFilters(true),
    getDefaultProductDeliveryCost(),
  ]);
  return (
    <div className="page-stack">
      <Heading
        title="Delivery costs"
        description="Set the platform delivery charge for one sellable package."
      />
      <DefaultCostPanel />
      <Filters
        query={query}
        filters={filters}
        placeholder="Product name, SKU or barcode"
      />
      {!items.length && <Empty>No products match this view.</Empty>}
      <div className="trade-card-grid">
        {items.map((item) => (
          <article className="panel page-stack" key={item.id}>
            <div className="trade-line">
              <TradeImage
                url={item.images[0]?.imageUrl}
                alt={item.images[0]?.altText ?? ""}
              />
              <div>
                <h2>{item.name}</h2>
                <p>
                  {item.sku} · {packageText(item)}
                </p>
              </div>
            </div>
            <dl className="trade-details">
              <div>
                <dt>Weight</dt>
                <dd>
                  {item.netWeightGrams
                    ? `${item.netWeightGrams.toString()} g`
                    : "—"}
                </dd>
              </div>
              <div>
                <dt>Configured cost</dt>
                <dd>
                  {item.deliveryCost ? rupees(item.deliveryCost.cost) : "—"}
                </dd>
              </div>
              <div>
                <dt>Effective cost</dt>
                <dd>{rupees(item.deliveryCost?.cost ?? defaultCost)}</dd>
              </div>
              <div>
                <dt>Source</dt>
                <dd>
                  {item.deliveryCost
                    ? "Custom product cost"
                    : "Platform default"}
                </dd>
              </div>
              <div>
                <dt>Affected listings</dt>
                <dd>{item._count.listings}</dd>
              </div>
            </dl>
            <CostForm
              key={
                item.deliveryCost?.cost.toFixed(2) ?? `default-${defaultCost}`
              }
              productId={item.id}
              current={(item.deliveryCost?.cost ?? defaultCost).toFixed(2)}
              affected={item._count.listings}
            />
            {item.deliveryCost && (
              <FixedAction
                operation="product-cost"
                ids={[item.id]}
                input={null}
                submit="Remove custom cost"
                confirm={`Use the platform default for all ${item._count.listings} listings?`}
              />
            )}
          </article>
        ))}
      </div>
      <PageLinks result={pagination} query={query} />
    </div>
  );
}
export async function AdminAudit({ query }: { query: Query }) {
  await dashboardUser("ADMIN");
  const { q, page, pageSize, skip } = pageQuery(query);
  const where = q
    ? {
        OR: [
          { action: { contains: q, mode: "insensitive" as const } },
          { entityType: { contains: q, mode: "insensitive" as const } },
          { entityId: { contains: q, mode: "insensitive" as const } },
        ],
      }
    : {};
  const [items, total] = await Promise.all([
    db.auditLog.findMany({
      where,
      skip,
      take: pageSize,
      orderBy: [{ createdAt: "desc" }, { id: "desc" }],
      include: { actor: { select: { name: true } } },
    }),
    db.auditLog.count({ where }),
  ]);
  return (
    <div className="page-stack">
      <Heading title="Audit logs" />
      <Filters query={query} placeholder="Action, entity type or ID" />
      {!items.length && <Empty>No audit entries match this view.</Empty>}
      <ul className="trade-records">
        {items.map((row) => (
          <li className="panel page-stack" key={row.id}>
            <div className="trade-line">
              <strong>{row.action.toLowerCase().replaceAll("_", " ")}</strong>
              <span>
                {row.actor.name} · {formatDate(row.createdAt)}
              </span>
              <span>
                {row.entityType} · {row.entityId}
              </span>
            </div>
            <details>
              <summary>Event details</summary>
              <pre className="trade-json">
                {JSON.stringify(row.metadata, null, 2)}
              </pre>
            </details>
          </li>
        ))}
      </ul>
      <PageLinks result={pagination(page, pageSize, total)} query={query} />
    </div>
  );
}
