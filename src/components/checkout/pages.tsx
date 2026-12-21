import Link from "next/link";
import { razorpayCheckoutEnabled } from "@/config/environment";
import { notFound } from "next/navigation";
import { dashboardUser } from "@/lib/authorization";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { idSchema, pageQuery, queryValue, type Query } from "@/lib/trade";
import { listAddresses } from "@/modules/addresses/repository";
import { marketplaceLocation } from "@/modules/marketplace/location";
import {
  codEnabled,
  onlineCheckoutEnabled,
  getCheckout,
  quoteCheckout,
  simulatorEnabled,
} from "@/modules/checkout/service";
import {
  eligibleCancellation,
  getOrder,
  nextSellerStatus,
  needsCancellationReview,
  orderList,
  sellerOrderMetrics,
} from "@/modules/orders/service";
import { rupees, TradeImage } from "@/components/seller/common";
import {
  ReconcilePaymentControl,
  ConfirmCheckout,
  CancellationReviewControl,
  OrderControls,
  PaymentControls,
  RefundControl,
} from "./controls";

const pretty = (value: string) =>
  value
    .toLowerCase()
    .replaceAll("_", " ")
    .replace(/^./, (letter) => letter.toUpperCase());
const date = (value: Date) =>
  new Intl.DateTimeFormat("en-IN", {
    dateStyle: "medium",
    timeStyle: "short",
    timeZone: "Asia/Kolkata",
  }).format(value);
function data(value: unknown): Record<string, unknown> {
  return value && typeof value === "object"
    ? (value as Record<string, unknown>)
    : {};
}
const fields = (value: unknown, keys: string[]) =>
  keys
    .map((key) => data(value)[key])
    .filter((value) => typeof value === "string" && value)
    .join(", ");
const fullAddress = (value: unknown) =>
  fields(value, [
    "addressLine1",
    "addressLine2",
    "village",
    "city",
    "district",
    "state",
    "postalCode",
  ]);
async function found<T>(task: Promise<T>) {
  try {
    return await task;
  } catch (error) {
    if (error instanceof AppError && error.code === "NOT_FOUND") notFound();
    throw error;
  }
}

export async function CheckoutReview({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  const actor = await dashboardUser("SHOPKEEPER");
  const query = await searchParams;
  const [{ address }, addresses, active] = await Promise.all([
    marketplaceLocation(actor.id),
    listAddresses(actor.id),
    db.checkoutSession.findFirst({
      where: {
        userId: actor.id,
        status: { in: ["PENDING_PAYMENT", "PAYMENT_FAILED"] },
        expiresAt: { gt: new Date() },
      },
      select: { id: true },
    }),
  ]);
  const eligible = addresses.filter(
    (item) => item.latitude !== null && item.longitude !== null,
  );
  const selected =
    eligible.find((item) => item.id === queryValue(query, "address")) ??
    eligible.find((item) => item.id === address?.id) ??
    eligible[0];
  const quote = selected ? await quoteCheckout(actor, selected.id) : null;
  return (
    <div className="wrap space-y-5 py-8">
      <div>
        <Link className="underline" href="/shopkeeper/cart">
          Back to cart
        </Link>
        <h1 className="mt-2 text-3xl font-bold">Checkout</h1>
      </div>
      {active && (
        <p className="panel">
          You have a checkout in progress.{" "}
          <Link
            className="underline"
            href={`/shopkeeper/checkout/${active.id}`}
          >
            Resume checkout
          </Link>
        </p>
      )}
      <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,1fr)_21rem]">
        <div className="space-y-5">
          <section className="panel space-y-3">
            <h2 className="text-xl font-semibold">Delivery address</h2>
            {eligible.length > 0 ? (
              <form className="flex flex-wrap gap-2" method="get">
                <label className="sr-only" htmlFor="checkout-address">
                  Saved delivery address
                </label>
                <select
                  id="checkout-address"
                  name="address"
                  defaultValue={selected?.id}
                  className="max-w-full rounded border px-3 py-2"
                >
                  {eligible.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.label} · {item.village || item.district}
                      {item.isDefault ? " · Default" : ""}
                    </option>
                  ))}
                </select>
                <button className="button button-outline">Use address</button>
              </form>
            ) : (
              <p>Add a saved address with a map pin to prepare your quote.</p>
            )}
            {selected && (
              <div>
                <strong>{selected.contactName}</strong>
                <p>{fullAddress(selected)}</p>
                <p>{selected.contactPhone}</p>
              </div>
            )}
            <Link href="/shopkeeper/addresses" className="underline">
              Manage addresses and map pins
            </Link>
          </section>
          <section className="panel space-y-3">
            <h2 className="text-xl font-semibold">Review store orders</h2>
            {!quote?.groups.length && (
              <p>
                {selected
                  ? "Your cart is empty."
                  : "Select a pinned address to check availability."}
              </p>
            )}
            {quote?.groups.map((group) => (
              <details
                key={group.store.id}
                open
                className="rounded-lg border p-4"
              >
                <summary className="font-semibold">
                  {group.store.name} · {rupees(group.pricing.total)}
                </summary>
                <ul className="mt-3 divide-y">
                  {group.items.map((item) => (
                    <li key={item.id} className="py-2">
                      <div className="flex flex-wrap justify-between gap-2">
                        <span>
                          {item.listing.product.name} × {item.quantity}
                        </span>
                        <strong>{rupees(item.pricing.total)}</strong>
                      </div>
                      <p className="text-sm">
                        Products {rupees(item.pricing.products)} · Delivery{" "}
                        {rupees(item.pricing.shipping)}
                      </p>
                      {(item.priceChanged || item.deliveryChanged) && (
                        <p className="text-sm">
                          Current prices have changed since you added this item.
                        </p>
                      )}
                      {item.issues.map((issue) => (
                        <p key={issue} className="market-warning">
                          {issue}
                        </p>
                      ))}
                    </li>
                  ))}
                </ul>
                {!group.minimumRemaining.isZero() && (
                  <p className="market-warning">
                    Add {rupees(group.minimumRemaining)} in eligible products to
                    meet this store’s minimum.
                  </p>
                )}
              </details>
            ))}
          </section>
        </div>
        <aside className="panel sticky bottom-0 z-10 space-y-4 lg:top-5">
          <h2 className="text-xl font-semibold">Order summary</h2>
          {quote && selected && (
            <>
              <dl className="space-y-2">
                <div className="flex justify-between">
                  <dt>Products</dt>
                  <dd>{rupees(quote.pricing.products)}</dd>
                </div>
                <div className="flex justify-between">
                  <dt>Delivery</dt>
                  <dd>{rupees(quote.pricing.shipping)}</dd>
                </div>
                <div className="flex justify-between border-t pt-2 text-lg font-bold">
                  <dt>Total payable</dt>
                  <dd>{rupees(quote.pricing.total)}</dd>
                </div>
              </dl>
              <p className="text-sm">
                {rupees(quote.taxAmount)} tax included in product prices.
              </p>
              <ConfirmCheckout
                key={quote.quoteHash}
                addressId={selected.id}
                quoteHash={quote.quoteHash}
                ready={quote.ready && !active}
                cod={codEnabled()}
                online={onlineCheckoutEnabled()}
              />
            </>
          )}
        </aside>
      </div>
    </div>
  );
}

export async function CheckoutDetails({
  params,
}: {
  params: Promise<{ checkoutId: string }>;
}) {
  const actor = await dashboardUser("SHOPKEEPER");
  const { checkoutId } = await params;
  if (!idSchema.safeParse(checkoutId).success) notFound();
  const checkout = await found(getCheckout(actor, checkoutId));
  const payment = checkout.paymentByCheckout[0];
  const placed = !!checkout.completedAt;
  return (
    <div className="wrap space-y-5 py-8">
      <Link
        className="underline"
        href={placed ? "/shopkeeper/orders" : "/shopkeeper/checkout"}
      >
        {placed ? "Order history" : "Checkout review"}
      </Link>
      <section className="panel space-y-3">
        <h1 className="text-3xl font-bold">
          {placed ? "Order confirmation" : "Checkout status"}
        </h1>
        <p className="break-all">{checkout.checkoutNumber}</p>
        <p>
          {pretty(checkout.status)} · {rupees(checkout.totalAmount)}
        </p>
        <p>
          Payment {pretty(payment.status)} · {pretty(checkout.paymentMethod)}
        </p>
        {checkout.paymentMethod === "CASH_ON_DELIVERY" && (
          <p>Amount due on delivery.</p>
        )}
        {checkout.status === "PENDING_PAYMENT" && (
          <p>Reservation expires {date(checkout.expiresAt)}.</p>
        )}
        <p>Delivery to {fullAddress(checkout.addressSnapshot)}</p>
      </section>
      <PaymentControls
        id={checkout.id}
        provider={payment.provider}
        status={checkout.status}
        expired={checkout.expiresAt <= new Date()}
        simulator={simulatorEnabled()}
        razorpay={razorpayCheckoutEnabled()}
      />
      {checkout.orderByCheckout.map((order) => (
        <article className="panel space-y-2" key={order.id}>
          <h2 className="text-lg font-semibold">
            {fields(order.sellerSnapshot, ["name"])}
          </h2>
          <p>
            {pretty(order.status)} · {rupees(order.totalAmount)}
          </p>
          <Link
            className="break-all underline"
            href={`/shopkeeper/orders/${order.id}`}
          >
            {order.orderNumber}
          </Link>
        </article>
      ))}
    </div>
  );
}

const statusOptions = [
  "PENDING_PAYMENT",
  "PLACED",
  "ACCEPTED",
  "PROCESSING",
  "PACKED",
  "READY_FOR_PICKUP",
  "CANCELLED",
  "REJECTED",
];
export async function OrdersPage({
  role,
  searchParams,
  storeId,
}: {
  role: "SHOPKEEPER" | "WHOLESALER" | "ADMIN";
  searchParams: Promise<Query>;
  storeId?: string;
}) {
  const actor = await dashboardUser(role);
  if (
    storeId &&
    (role !== "WHOLESALER" || !idSchema.safeParse(storeId).success)
  )
    notFound();
  const scopedStore = storeId
    ? await db.store.findFirst({
        where: { id: storeId, ownerId: actor.id },
        select: { id: true, name: true },
      })
    : null;
  if (storeId && !scopedStore) notFound();
  const query = await searchParams;
  const search = scopedStore ? { ...query, store: scopedStore.id } : query;
  const { page, pageSize } = pageQuery(search);
  const q = queryValue(search, "q");
  const status = queryValue(search, "status");
  const [rows, stores, metrics] = await Promise.all([
    orderList(actor, search, true),
    role === "WHOLESALER"
      ? db.store.findMany({
          where: { ownerId: actor.id },
          select: { id: true, name: true },
          orderBy: { name: "asc" },
        })
      : [],
    role === "WHOLESALER"
      ? sellerOrderMetrics(actor, idSchema.safeParse(search.store).data)
      : null,
  ]);
  const root = scopedStore
    ? `/wholesaler/stores/${scopedStore.id}/orders`
    : `/${role.toLowerCase()}/orders`;
  const pageLink = (value: number) =>
    `${root}?${new URLSearchParams({ ...Object.fromEntries(Object.entries(search).filter((entry): entry is [string, string] => typeof entry[1] === "string")), page: String(value) })}`;
  return (
    <div className="wrap space-y-5 py-8">
      <h1 className="text-3xl font-bold">
        {role === "SHOPKEEPER"
          ? "Your orders"
          : scopedStore
            ? `${scopedStore.name} orders`
            : "Orders"}
      </h1>
      {scopedStore && (
        <Link href="/wholesaler/orders" className="underline">
          Orders from all stores
        </Link>
      )}
      {metrics && (
        <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {[
            ["New orders", metrics.counts.get("PLACED") ?? 0],
            ["Accepted", metrics.counts.get("ACCEPTED") ?? 0],
            ["Processing", metrics.counts.get("PROCESSING") ?? 0],
            ["Packed", metrics.counts.get("PACKED") ?? 0],
            ["Ready for pickup", metrics.counts.get("READY_FOR_PICKUP") ?? 0],
            [
              "Cancelled or rejected",
              (metrics.counts.get("CANCELLED") ?? 0) +
                (metrics.counts.get("REJECTED") ?? 0),
            ],
            ["Confirmed product sales", rupees(metrics.productAmount)],
          ].map(([label, count]) => (
            <div className="panel" key={label}>
              <dt className="text-sm">{label}</dt>
              <dd className="text-xl font-bold">{count}</dd>
            </div>
          ))}
        </dl>
      )}
      {role === "ADMIN" && (
        <nav className="flex gap-2" aria-label="Cancellation reviews">
          <Link href="/admin/orders" className="button button-outline">
            All orders
          </Link>
          <Link
            href="/admin/orders?cancellation=pending"
            className="button button-outline"
          >
            Pending cancellation reviews
          </Link>
        </nav>
      )}
      <form className="panel flex flex-wrap items-end gap-3" method="get">
        {search.cancellation === "pending" && (
          <input type="hidden" name="cancellation" value="pending" />
        )}
        <label className="grid gap-1">
          Order number
          <input
            name="q"
            defaultValue={q}
            className="rounded border px-3 py-2"
          />
        </label>
        <label className="grid gap-1">
          Status
          <select
            name="status"
            defaultValue={status}
            className="rounded border px-3 py-2"
          >
            <option value="">All statuses</option>
            {statusOptions
              .filter(
                (value) => role !== "WHOLESALER" || value !== "PENDING_PAYMENT",
              )
              .map((value) => (
                <option key={value} value={value}>
                  {pretty(value)}
                </option>
              ))}
          </select>
        </label>
        <label className="grid gap-1">
          From date
          <input
            name="date"
            type="date"
            defaultValue={queryValue(search, "date")}
            className="rounded border px-3 py-2"
          />
        </label>
        <label className="grid gap-1">
          Through date
          <input
            name="until"
            type="date"
            defaultValue={queryValue(search, "until")}
            className="rounded border px-3 py-2"
          />
        </label>
        <label className="grid gap-1">
          Payment status
          <select
            name="paymentStatus"
            defaultValue={queryValue(search, "paymentStatus")}
            className="rounded border px-3 py-2"
          >
            <option value="">All payments</option>
            {[
              "PENDING",
              "CAPTURED",
              "FAILED",
              "EXPIRED",
              "REFUNDED",
              "CANCELLED",
            ].map((value) => (
              <option key={value} value={value}>
                {pretty(value)}
              </option>
            ))}
          </select>
        </label>
        {!scopedStore && stores.length > 0 && (
          <label className="grid gap-1">
            Store
            <select
              name="store"
              defaultValue={queryValue(search, "store")}
              className="max-w-full rounded border px-3 py-2"
            >
              <option value="">All stores</option>
              {stores.map((store) => (
                <option key={store.id} value={store.id}>
                  {store.name}
                </option>
              ))}
            </select>
          </label>
        )}
        <button className="button button-primary">Filter</button>
      </form>
      {rows.length === 0 && (
        <p className="panel">No orders match your filters.</p>
      )}
      <div className="grid gap-3">
        {rows.slice(0, pageSize).map((order) => (
          <article
            className="panel flex flex-wrap items-center justify-between gap-3"
            key={order.id}
          >
            <div>
              <h2 className="font-semibold">
                {fields(order.sellerSnapshot, ["name"])}
              </h2>
              <p className="break-all text-sm">{order.orderNumber}</p>
              <p className="text-sm">{date(order.createdAt)}</p>
              {role !== "SHOPKEEPER" && (
                <p className="text-sm">
                  {order.shopkeeper.name}
                  {order.shopkeeper.shopkeeper?.shopName &&
                    ` · ${order.shopkeeper.shopkeeper.shopName}`}
                </p>
              )}
              <p className="text-sm">
                {order._count.orderItemByOrder} product lines ·{" "}
                {rupees(order.productSubtotal)} products
              </p>
            </div>
            <div>
              <p>{pretty(order.status)}</p>
              {order.cancellationReviewStatus === "PENDING" && (
                <p className="text-sm">Cancellation review pending</p>
              )}
              <p className="text-sm">Payment {pretty(order.paymentStatus)}</p>
              <strong>{rupees(order.totalAmount)}</strong>
            </div>
            <Link
              className="button button-outline"
              href={`/${role.toLowerCase()}/orders/${order.id}`}
            >
              View order
            </Link>
          </article>
        ))}
      </div>
      <nav aria-label="Order pages" className="flex gap-3">
        {page > 1 && (
          <Link href={pageLink(page - 1)} className="button button-outline">
            Previous
          </Link>
        )}
        {rows.length > pageSize && (
          <Link href={pageLink(page + 1)} className="button button-outline">
            Next
          </Link>
        )}
      </nav>
    </div>
  );
}

export async function OrderDetails({
  role,
  params,
}: {
  role: "SHOPKEEPER" | "WHOLESALER" | "ADMIN";
  params: Promise<{ orderId: string }>;
}) {
  const actor = await dashboardUser(role);
  const { orderId } = await params;
  if (!idSchema.safeParse(orderId).success) notFound();
  const order = await found(getOrder(actor, orderId));
  const receipt = order.invoiceByOrder.find(
    (row) => row.documentType === "ORDER_RECEIPT",
  );
  const mayCancel = eligibleCancellation(role, order.status);
  const allocation = order.paymentAllocationByOrder[0];
  const paid =
    allocation && order.checkout.paymentMethod === "ONLINE"
      ? allocation.allocatedAmount
      : null;
  return (
    <div className="wrap space-y-5 py-8">
      <Link className="underline" href={`/${role.toLowerCase()}/orders`}>
        All orders
      </Link>
      <section className="panel space-y-3">
        <h1 className="text-3xl font-bold">
          {fields(order.sellerSnapshot, ["name"])}
        </h1>
        <p className="break-all">{order.orderNumber}</p>
        <p>
          {pretty(order.status)} · Payment {pretty(order.paymentStatus)}
        </p>
        <p>{date(order.createdAt)}</p>
        {order.deliveryByOrder[0] && (
          <Link
            className="button button-outline"
            href={
              role === "SHOPKEEPER"
                ? `/shopkeeper/orders/${order.id}/tracking`
                : role === "ADMIN"
                  ? `/admin/deliveries/${order.deliveryByOrder[0].id}`
                  : `/wholesaler/orders/${order.id}/delivery`
            }
          >
            {role === "SHOPKEEPER"
              ? "Track order"
              : "View delivery and handover"}
          </Link>
        )}
        {role === "SHOPKEEPER" && order.status === "DELIVERED" && (
          <Link
            className="underline"
            href={`/shopkeeper/orders/${order.id}/reviews`}
          >
            Review your purchase
          </Link>
        )}
        {role !== "ADMIN" && (
          <Link
            className="underline"
            href={`/${role.toLowerCase()}/support?order=${order.id}`}
          >
            Get order support
          </Link>
        )}
        {order.cancellationReason && <p>{order.cancellationReason}</p>}
        {order.cancellationReviewStatus && (
          <p>
            Cancellation review {pretty(order.cancellationReviewStatus)}
            {order.cancellationRequestReason &&
              ` · ${order.cancellationRequestReason}`}
          </p>
        )}
        {role === "ADMIN" && order.cancellationReviewStatus === "PENDING" && (
          <CancellationReviewControl id={order.id} action="decline" />
        )}
        {!order.cancellationReviewStatus &&
          needsCancellationReview(role, order.status) && (
            <CancellationReviewControl id={order.id} action="request" />
          )}
        {role === "SHOPKEEPER" && order.status === "PENDING_PAYMENT" && (
          <Link
            className="underline"
            href={`/shopkeeper/checkout/${order.checkoutId}`}
          >
            View checkout and payment
          </Link>
        )}
        {receipt && (
          <p>
            <a className="underline" href={`/api/orders/${order.id}/receipt`}>
              Download development receipt
            </a>
          </p>
        )}
        {order.invoiceByOrder.some(
          (row) => row.documentType === "PAYMENT_RECEIPT",
        ) && (
          <p>
            <a
              className="underline"
              href={`/api/orders/${order.id}/receipt?type=payment`}
            >
              Download development payment receipt
            </a>
          </p>
        )}
        <OrderControls
          id={order.id}
          status={order.status}
          next={
            role === "WHOLESALER"
              ? nextSellerStatus(order.status)?.replaceAll("_", " ")
              : undefined
          }
          reorderAllowed={role === "SHOPKEEPER" && !!receipt}
          cancel={mayCancel && order.status !== "PENDING_PAYMENT"}
          reject={role === "WHOLESALER" && order.status === "PLACED"}
          refundValue={
            order.paymentStatus === "CAPTURED"
              ? rupees(order.totalAmount)
              : undefined
          }
        />
      </section>
      <section className="panel space-y-3">
        <h2 className="text-xl font-semibold">Delivery address</h2>
        <p>
          {fields(order.deliveryAddressSnapshot, [
            "contactName",
            "contactPhone",
          ])}
        </p>
        <p>{fullAddress(order.deliveryAddressSnapshot)}</p>
      </section>
      <section className="panel space-y-3">
        <h2 className="text-xl font-semibold">Payment</h2>
        <p>
          {pretty(order.checkout.paymentMethod)} · {pretty(order.paymentStatus)}
        </p>
        {paid && (
          <p>
            Captured for this order {rupees(paid)} · Refunded{" "}
            {rupees(allocation.refundedAmount)}
          </p>
        )}
        {allocation && role !== "WHOLESALER" && (
          <p className="break-all text-sm">
            Payment reference {allocation.payment.id}
          </p>
        )}
      </section>
      <section className="panel space-y-3">
        <h2 className="text-xl font-semibold">Products</h2>
        <ul className="divide-y">
          {order.orderItemByOrder.map((item) => (
            <li
              key={item.id}
              className="flex flex-wrap items-center justify-between gap-3 py-3"
            >
              <div className="flex items-center gap-3">
                <TradeImage url={item.productImageUrl} alt={item.productName} />
                <div>
                  <strong>{item.productName}</strong>
                  <p>
                    {pretty(item.packagingType)} · {item.unitsPerPackage} ×{" "}
                    {item.unitQuantity.toString()} {pretty(item.baseUnit)}
                  </p>
                  <p>
                    {item.quantity} packages · {rupees(item.unitSellingPrice)}{" "}
                    merchandise and {rupees(item.unitDeliveryCost)} delivery per
                    package
                  </p>
                </div>
              </div>
              <strong>{rupees(item.totalAmount)}</strong>
            </li>
          ))}
        </ul>
        <p>
          Products {rupees(order.productSubtotal)} · Delivery{" "}
          {rupees(order.deliverySubtotal)} · Total {rupees(order.totalAmount)}
        </p>
        <p>Includes {rupees(order.taxAmount)} product tax.</p>
      </section>
      <section className="panel space-y-3">
        <h2 className="text-xl font-semibold">Order history</h2>
        <ol className="space-y-2">
          {order.orderStatusHistoryByOrder.map((event) => (
            <li key={event.id}>
              {pretty(event.newStatus)} · {date(event.createdAt)}
              {event.reason && ` · ${event.reason}`}
              {event.newStatus === "READY_FOR_PICKUP" &&
                role !== "SHOPKEEPER" && (
                  <p className="text-sm">
                    {String(data(event.metadata).packageCount ?? "")} packages
                    {typeof data(event.metadata).estimatedWeightGrams ===
                      "string" &&
                      ` · ${data(event.metadata).estimatedWeightGrams} g estimated`}
                    {typeof data(event.metadata).pickupInstructions ===
                      "string" &&
                      ` · ${data(event.metadata).pickupInstructions}`}
                  </p>
                )}
            </li>
          ))}
        </ol>
        {order.refundByOrder.map((refund) => (
          <p key={refund.id}>
            Refund {rupees(refund.amount)} · {pretty(refund.status)}
          </p>
        ))}
        {role === "ADMIN" &&
          order.inventoryReservationByOrder.map((reservation) => (
            <p key={reservation.id}>
              {reservation.quantity} packages · {pretty(reservation.status)}
            </p>
          ))}
      </section>
    </div>
  );
}

export async function AdminPayments({
  section,
  id,
  search,
}: {
  section: "checkouts" | "payments" | "refunds";
  id?: string;
  search: Query;
}) {
  await dashboardUser("ADMIN");
  if (id && !idSchema.safeParse(id).success) notFound();
  const { skip, pageSize, page } = pageQuery(search);
  const range = {
    skip,
    take: pageSize,
    orderBy: { createdAt: "desc" as const },
  };
  const [rows, detail, events, metrics] = await Promise.all([
    id
      ? []
      : section === "checkouts"
        ? db.checkoutSession.findMany({
            ...range,
            select: {
              id: true,
              checkoutNumber: true,
              status: true,
              totalAmount: true,
            },
          })
        : section === "payments"
          ? db.payment.findMany({
              ...range,
              select: {
                id: true,
                provider: true,
                status: true,
                amount: true,
                checkout: { select: { checkoutNumber: true } },
              },
            })
          : db.refund.findMany({
              ...range,
              select: {
                id: true,
                refundNumber: true,
                status: true,
                amount: true,
              },
            }),
    !id
      ? null
      : section === "checkouts"
        ? db.checkoutSession.findUnique({
            where: { id },
            omit: { idempotencyKey: true, requestHash: true, quoteHash: true },
            include: {
              orderByCheckout: true,
              inventoryReservationByCheckout: true,
            },
          })
        : section === "payments"
          ? db.payment.findUnique({
              where: { id },
              include: {
                paymentAttemptByPayment: true,
                paymentAllocationByPayment: true,
              },
            })
          : db.refund.findUnique({ where: { id } }),
    section === "payments" && !id
      ? db.paymentWebhookEvent.findMany({
          orderBy: { receivedAt: "desc" },
          take: 20,
          select: {
            id: true,
            eventType: true,
            processingStatus: true,
            processingAttempts: true,
            lastError: true,
          },
        })
      : [],
    id
      ? []
      : Promise.all([
          db.checkoutSession
            .count({ where: { status: "PENDING_PAYMENT" } })
            .then((count) => ["Pending checkouts", count] as const),
          db.checkoutSession
            .count({ where: { status: "EXPIRED" } })
            .then((count) => ["Expired checkouts", count] as const),
          db.payment
            .count({ where: { status: "CAPTURED" } })
            .then((count) => ["Captured payments", count] as const),
          db.payment
            .count({ where: { status: "FAILED" } })
            .then((count) => ["Failed payments", count] as const),
          db.refund
            .count({ where: { status: { in: ["REQUESTED", "PROCESSING"] } } })
            .then((count) => ["Pending refunds", count] as const),
          db.refund
            .count({ where: { status: "FAILED" } })
            .then((count) => ["Failed refunds", count] as const),
          db.order
            .count({ where: { status: "READY_FOR_PICKUP" } })
            .then((count) => ["Ready for pickup", count] as const),
        ]),
  ]);
  if (id && !detail) notFound();
  return (
    <div className="wrap space-y-5 py-8">
      <nav className="flex flex-wrap gap-3">
        {["orders", "checkouts", "payments", "refunds"].map((item) => (
          <Link
            key={item}
            className="button button-outline"
            href={`/admin/${item}`}
          >
            {pretty(item)}
          </Link>
        ))}
      </nav>
      <h1 className="text-3xl font-bold">{pretty(section)}</h1>
      {!!metrics.length && (
        <dl className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {metrics.map(([label, count]) => (
            <div className="panel" key={label}>
              <dt className="text-sm">{label}</dt>
              <dd className="text-xl font-bold">{count}</dd>
            </div>
          ))}
        </dl>
      )}
      {detail && (
        <section className="panel space-y-3">
          <p>{pretty(detail.status)}</p>
          {section === "refunds" &&
            detail.status !== "PROCESSED" &&
            detail.status !== "REJECTED" && <RefundControl id={detail.id} />}
          {"provider" in detail && detail.provider === "RAZORPAY" && (
            <ReconcilePaymentControl id={detail.id} />
          )}
          <pre className="overflow-auto whitespace-pre-wrap break-all text-sm">
            {JSON.stringify(detail, null, 2)}
          </pre>
        </section>
      )}
      {!id &&
        rows.map((row) => (
          <article
            key={row.id}
            className="panel flex flex-wrap items-center justify-between gap-3"
          >
            <div>
              <strong>
                {"checkoutNumber" in row
                  ? row.checkoutNumber
                  : "refundNumber" in row
                    ? row.refundNumber
                    : row.checkout.checkoutNumber}
              </strong>
              <p>
                {pretty(row.status)} ·{" "}
                {rupees("totalAmount" in row ? row.totalAmount : row.amount)}
              </p>
            </div>
            <Link
              className="button button-outline"
              href={`/admin/${section}/${row.id}`}
            >
              View details
            </Link>
          </article>
        ))}
      {!id && !rows.length && <p className="panel">No records yet.</p>}
      {!id && (
        <nav className="flex gap-3" aria-label="Record pages">
          {page > 1 && (
            <Link href={`/admin/${section}?page=${page - 1}`}>Previous</Link>
          )}
          {rows.length === pageSize && (
            <Link href={`/admin/${section}?page=${page + 1}`}>Next</Link>
          )}
        </nav>
      )}
      {events.length > 0 && (
        <section className="panel space-y-2">
          <h2 className="font-semibold">Recent payment events</h2>
          {events.map((event) => (
            <p key={event.id}>
              {event.eventType} · {pretty(event.processingStatus)} ·{" "}
              {event.processingAttempts} attempts {event.lastError}
            </p>
          ))}
        </section>
      )}
    </div>
  );
}
