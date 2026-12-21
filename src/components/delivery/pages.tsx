import { settlementSimulation } from "@/config/environment";
import { randomUUID } from "node:crypto";
import { Prisma, VehicleType, type DeliveryStatus } from "@prisma/client";
import Link from "next/link";
import { notFound } from "next/navigation";
import { dashboardUser } from "@/lib/authorization";
import { db } from "@/lib/db";
import { idSchema, pageQuery, queryValue, type Query } from "@/lib/trade";
import { listDeliveries, scope } from "@/modules/deliveries/lifecycle";
import { documentTypes } from "@/modules/deliveries/partners";
import {
  activePolicy,
  candidates,
  payout,
} from "@/modules/deliveries/dispatch";
import {
  deliveryUnitEconomics,
  financeDates,
  financeSummary,
  previewDeliveryMargin,
} from "@/modules/finance/reporting";
import { decimal } from "@/modules/finance/ledger";
import { reconcileLedger } from "@/modules/finance/settlements";
import type { Role } from "@/modules/auth/roles";
import { PageLinks, rupees } from "@/components/seller/common";
import { LocationMap } from "@/components/seller/map-loader";
import { DeliveryForm, LocationForm, TrackingRefresh } from "./controls";

const label = (value: string) =>
  value
    .toLowerCase()
    .replaceAll("_", " ")
    .replace(/^./, (letter) => letter.toUpperCase());
const date = (value: Date) =>
  value.toLocaleString("en-IN", {
    timeZone: "Asia/Kolkata",
    dateStyle: "medium",
    timeStyle: "short",
  });
const inputClass = "rounded border px-3 py-2";
const navigation = (lat: number, lng: number) =>
  `https://www.openstreetmap.org/?mlat=${lat}&mlon=${lng}#map=17/${lat}/${lng}`;
const rolePath = {
  DELIVERY_PERSON: "/delivery",
  ADMIN: "/admin/deliveries",
  WHOLESALER: "/wholesaler/deliveries",
  SHOPKEEPER: "/shopkeeper/orders",
};
const active: DeliveryStatus[] = [
  "ASSIGNED",
  "EN_ROUTE_TO_PICKUP",
  "ARRIVED_AT_PICKUP",
  "PICKED_UP",
  "OUT_FOR_DELIVERY",
  "ARRIVED_AT_DROPOFF",
  "DELIVERY_FAILED",
  "RETURN_REQUIRED",
  "RETURNING_TO_STORE",
];
const next: Partial<Record<DeliveryStatus, string>> = {
  ASSIGNED: "Start pickup",
  EN_ROUTE_TO_PICKUP: "Arrive at pickup",
  PICKED_UP: "Start delivery",
  OUT_FOR_DELIVERY: "Arrive at customer",
  RETURN_REQUIRED: "Start store return",
};
const issueTypes = [
  "CUSTOMER_UNAVAILABLE",
  "INCORRECT_ADDRESS",
  "VEHICLE_BREAKDOWN",
  "DAMAGED_PACKAGE",
  "MISSING_PACKAGE",
  "STORE_NOT_READY",
  "PAYMENT_COLLECTION_FAILED",
  "OTHER",
];
function address(snapshot: Prisma.JsonValue) {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot))
    return "";
  return [
    "addressLine1",
    "addressLine2",
    "village",
    "city",
    "district",
    "state",
    "postalCode",
  ]
    .map((key) => snapshot[key])
    .filter((value) => typeof value === "string" && value)
    .join(", ");
}
function DeliveryContact({ snapshot }: { snapshot: Prisma.JsonValue }) {
  if (!snapshot || typeof snapshot !== "object" || Array.isArray(snapshot))
    return null;
  const name =
    typeof snapshot.contactName === "string" ? snapshot.contactName : null;
  const phone =
    typeof snapshot.contactPhone === "string" &&
    /^\+?[0-9]{8,15}$/.test(snapshot.contactPhone)
      ? snapshot.contactPhone
      : null;
  if (!name && !phone) return null;
  return (
    <p>
      {name}
      {name && phone ? " · " : ""}
      {phone && (
        <a className="underline" href={`tel:${phone}`}>
          {phone}
        </a>
      )}
    </p>
  );
}
function Text({
  name,
  title,
  required = true,
}: {
  name: string;
  title: string;
  required?: boolean;
}) {
  return (
    <label className="grid gap-1">
      {title}
      <input
        className={inputClass}
        name={name}
        required={required}
        maxLength={500}
      />
    </label>
  );
}
export async function DeliveryList({
  role,
  mode,
  searchParams,
}: {
  role: Role;
  mode?: "active" | "history" | "unassigned" | "issues";
  searchParams: Promise<Query>;
}) {
  const actor = await dashboardUser(role);
  const query = await searchParams;
  const { page, pageSize, skip } = pageQuery(query);
  const window = { skip, take: pageSize + 1 };
  const status =
    mode === "active"
      ? { in: active }
      : mode === "history"
        ? { notIn: active }
        : mode === "unassigned"
          ? "PENDING_ASSIGNMENT"
          : undefined;
  const rows =
    mode === "issues" ? [] : await listDeliveries(actor, status, window);
  const issues =
    role === "ADMIN" && mode === "issues"
      ? await db.deliveryIssue.findMany({
          where: { status: { not: "RESOLVED" } },
          select: {
            id: true,
            deliveryId: true,
            issueType: true,
            description: true,
            delivery: { select: { deliveryNumber: true } },
          },
          ...window,
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
        })
      : [];
  return (
    <div className="wrap space-y-4 py-8">
      <h1 className="text-3xl font-bold">
        {mode === "active"
          ? "Active deliveries"
          : mode === "history"
            ? "Delivery history"
            : mode === "unassigned"
              ? "Unassigned deliveries"
              : mode === "issues"
                ? "Delivery issues"
                : "Deliveries"}
      </h1>
      {role === "ADMIN" && (
        <section className="panel flex flex-wrap items-start gap-3">
          <Link className="button button-outline" href="/admin/deliveries">
            All deliveries
          </Link>
          <Link
            className="button button-outline"
            href="/admin/deliveries/unassigned"
          >
            Unassigned
          </Link>
          <Link
            className="button button-outline"
            href="/admin/deliveries/issues"
          >
            Issues
          </Link>
          <DeliveryForm operation="dispatch" label="Run dispatch" />
        </section>
      )}
      {mode === "issues" ? (
        issues.length ? (
          issues.slice(0, pageSize).map((row) => (
            <article className="panel" key={row.id}>
              <Link
                className="underline"
                href={`/admin/deliveries/${row.deliveryId}`}
              >
                {row.delivery.deliveryNumber}
              </Link>
              <p>
                {label(row.issueType)} · {row.description}
              </p>
            </article>
          ))
        ) : (
          <p className="panel">No unresolved issues.</p>
        )
      ) : (
        <>
          {!rows.length && <p className="panel">No deliveries to show.</p>}
          {rows.slice(0, pageSize).map((row) => (
            <article
              className="panel flex flex-wrap items-center justify-between gap-3"
              key={row.id}
            >
              <div>
                <p className="break-all font-semibold">{row.deliveryNumber}</p>
                <p>
                  {label(row.status)} · {row.packageCount.toString()} packages ·{" "}
                  {date(row.readyAt)}
                </p>
              </div>
              <Link
                className="button button-outline"
                href={
                  role === "SHOPKEEPER"
                    ? `/shopkeeper/orders/${row.orderId}/tracking`
                    : `${rolePath[role]}/${row.id}`
                }
              >
                View delivery
              </Link>
            </article>
          ))}
        </>
      )}
      <PageLinks
        result={{ page, hasNext: rows.length + issues.length > pageSize }}
        query={query}
      />
    </div>
  );
}

export async function OfferPage({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  const actor = await dashboardUser("DELIVERY_PERSON");
  const query = await searchParams;
  const { page, pageSize, skip } = pageQuery(query);
  const [profile, offers] = await Promise.all([
    db.deliveryPersonProfile.findUniqueOrThrow({
      where: { userId: actor.id },
      omit: { drivingLicenseNumber: true },
    }),
    db.deliveryAssignment.findMany({
      where: {
        deliveryPartnerId: actor.id,
        status: "OFFERED",
        expiresAt: { gt: new Date() },
      },
      select: {
        id: true,
        offeredPayout: true,
        expiresAt: true,
        estimatedDeliveryDistanceKm: true,
        estimatedPickupDistanceKm: true,
        delivery: {
          select: {
            deliveryNumber: true,
            store: { select: { name: true, district: true } },
            packageCount: true,
            totalWeightGrams: true,
          },
        },
      },
      orderBy: [{ expiresAt: "asc" }, { id: "asc" }],
      skip,
      take: pageSize + 1,
    }),
  ]);
  return (
    <div className="wrap space-y-4 py-8">
      <h1 className="text-3xl font-bold">Delivery offers</h1>
      <section className="panel space-y-3">
        <p>
          {label(profile.verificationStatus)} ·{" "}
          {label(profile.availabilityStatus)}
        </p>
        {profile.verificationStatus !== "VERIFIED" && (
          <Link className="underline" href="/delivery/verification">
            Complete verification
          </Link>
        )}
        {profile.verificationStatus === "VERIFIED" &&
          profile.availabilityStatus !== "BUSY" && (
            <DeliveryForm
              operation="availability"
              label={
                profile.availabilityStatus === "AVAILABLE"
                  ? "Go offline"
                  : "Go available"
              }
              hidden={{
                status:
                  profile.availabilityStatus === "AVAILABLE"
                    ? "OFFLINE"
                    : "AVAILABLE",
              }}
            />
          )}
        {profile.availabilityStatus === "AVAILABLE" && <LocationForm />}
      </section>
      {!offers.length && <p className="panel">No current offers.</p>}
      {offers.slice(0, pageSize).map((row) => (
        <article className="panel space-y-3" key={row.id}>
          <h2 className="font-semibold">
            {row.delivery.store.name} · {row.delivery.store.district}
          </h2>
          <p>
            {row.delivery.packageCount.toString()} packages ·{" "}
            {row.delivery.totalWeightGrams?.div(1000).toString()} kg
          </p>
          <p>
            Pickup {row.estimatedPickupDistanceKm.toString()} km away ·
            Estimated leg {row.estimatedDeliveryDistanceKm.toString()} km
          </p>
          <p>
            Estimated earnings {rupees(row.offeredPayout)} · Expires{" "}
            {date(row.expiresAt)}
          </p>
          <div className="flex flex-wrap gap-3">
            <DeliveryForm
              operation="respond"
              id={row.id}
              label="Accept offer"
              hidden={{ decision: "accept" }}
            />
            <DeliveryForm
              operation="respond"
              id={row.id}
              label="Decline offer"
              hidden={{ decision: "decline" }}
            />
          </div>
        </article>
      ))}
      <PageLinks
        result={{ page, hasNext: offers.length > pageSize }}
        query={query}
      />
      <Link className="underline" href="/delivery/active">
        View active deliveries
      </Link>
    </div>
  );
}

export async function DeliveryDetails({
  role,
  id,
  byOrder = false,
}: {
  role: Role;
  id: string;
  byOrder?: boolean;
}) {
  const actor = await dashboardUser(role);
  if (!idSchema.safeParse(id).success) notFound();
  const readAt = new Date();
  const delivery = await db.delivery.findFirst({
    where: { ...scope(actor), ...(byOrder ? { orderId: id } : { id }) },
    include: {
      order: {
        select: {
          orderNumber: true,
          totalAmount: true,
          checkout: { select: { paymentMethod: true } },
          orderItemByOrder: {
            select: { id: true, productName: true, quantity: true },
          },
        },
      },
      cashCollectionByDelivery: {
        select: { amount: true, collectedAt: true, remittedAt: true },
        take: 1,
      },
      store: { select: { name: true } },
      currentDeliveryPartner: { select: { name: true } },
      deliveryStatusHistoryByDelivery: {
        orderBy: { createdAt: "asc" },
        take: 100,
        select: { id: true, newStatus: true, createdAt: true, reason: true },
      },
      deliveryLocationByDelivery: {
        where: {
          receivedAt: { gte: new Date(readAt.getTime() - 20 * 60_000) },
        },
        orderBy: { receivedAt: "desc" },
        take: 1,
        select: { latitude: true, longitude: true, receivedAt: true },
      },
      deliveryIssueByDelivery: {
        where: role === "ADMIN" ? {} : { reportedById: actor.id },
        orderBy: { createdAt: "desc" },
        take: 20,
      },
      deliveryAssignmentByDelivery: {
        where: role === "ADMIN" ? {} : { id: { in: [] } },
        take: 20,
        orderBy: { createdAt: "desc" },
        include: { deliveryPartner: { select: { name: true } } },
      },
    },
  });
  if (!delivery) notFound();
  const { status } = delivery;
  const partner = role === "DELIVERY_PERSON",
    buyer = role === "SHOPKEEPER",
    seller = role === "WHOLESALER",
    admin = role === "ADMIN";
  const isCash = delivery.order.checkout.paymentMethod === "CASH_ON_DELIVERY";
  const cashCollection = delivery.cashCollectionByDelivery[0];
  const tracking = buyer
    ? ["PICKED_UP", "OUT_FOR_DELIVERY", "ARRIVED_AT_DROPOFF"].includes(status)
    : partner ||
      admin ||
      (seller &&
        ["ASSIGNED", "EN_ROUTE_TO_PICKUP", "ARRIVED_AT_PICKUP"].includes(
          status,
        ));
  const latest = tracking ? delivery.deliveryLocationByDelivery[0] : null;
  const proofType = partner
    ? (
        {
          ARRIVED_AT_PICKUP: "PICKUP_PHOTO",
          PICKED_UP: "PICKUP_PHOTO",
          ARRIVED_AT_DROPOFF: "DELIVERY_PHOTO",
          RETURNING_TO_STORE: "RETURN_PHOTO",
        } as Record<string, string>
      )[status]
    : undefined;
  const proofs = await db.deliveryProof.findMany({
    where: {
      deliveryId: delivery.id,
      storageReference: { not: null },
      proofType: buyer
        ? status === "DELIVERED"
          ? "DELIVERY_PHOTO"
          : { in: [] }
        : seller
          ? { in: ["PICKUP_PHOTO", "RETURN_PHOTO"] }
          : undefined,
    },
    select: { id: true, proofType: true, notes: true },
    take: 20,
    orderBy: { createdAt: "desc" },
  });
  const pickup =
    partner &&
    [
      "ASSIGNED",
      "EN_ROUTE_TO_PICKUP",
      "ARRIVED_AT_PICKUP",
      "RETURN_REQUIRED",
      "RETURNING_TO_STORE",
    ].includes(status);
  const toDropoff =
    partner &&
    ["PICKED_UP", "OUT_FOR_DELIVERY", "ARRIVED_AT_DROPOFF"].includes(status);
  const available =
    admin && status === "PENDING_ASSIGNMENT"
      ? await candidates(db, delivery)
      : [];
  const preferred = available[0];
  const policy = preferred
    ? await activePolicy(db, preferred.vehicleType)
    : null;
  const estimate =
    admin && policy && delivery.estimatedDistanceKm && delivery.totalWeightGrams
      ? payout(
          policy,
          decimal(preferred.kilometres).toDecimalPlaces(3),
          delivery.estimatedDistanceKm,
          delivery.totalWeightGrams,
        )
      : admin && delivery.assignedAt
        ? delivery.estimatedPartnerPayout
        : null;
  const profitability = estimate
    ? await previewDeliveryMargin(actor, delivery.id, estimate)
    : null;
  const pickCode = seller && status === "ARRIVED_AT_PICKUP",
    dropCode =
      buyer && ["OUT_FOR_DELIVERY", "ARRIVED_AT_DROPOFF"].includes(status),
    returnCode = seller && status === "RETURNING_TO_STORE";
  const verify = partner
    ? (
        {
          ARRIVED_AT_PICKUP: "PICKUP",
          ARRIVED_AT_DROPOFF: "DROPOFF",
          RETURNING_TO_STORE: "RETURN",
        } as const
      )[
        status as
          "ARRIVED_AT_PICKUP" | "ARRIVED_AT_DROPOFF" | "RETURNING_TO_STORE"
      ]
    : undefined;
  return (
    <div className="wrap space-y-4 py-8">
      <Link
        className="underline"
        href={
          buyer || seller
            ? `/${buyer ? "shopkeeper" : "wholesaler"}/orders/${delivery.orderId}`
            : partner
              ? "/delivery/active"
              : "/admin/deliveries"
        }
      >
        {buyer || seller ? "Back to order" : "Back to deliveries"}
      </Link>
      <section className="panel space-y-3">
        <h1 className="text-3xl font-bold">
          {buyer ? "Track order" : "Delivery details"}
        </h1>
        <p className="break-all">{delivery.deliveryNumber}</p>
        <p className="text-lg font-semibold">{label(status)}</p>
        <dl className="space-y-1">
          <div>
            <dt className="inline font-semibold">Payment method</dt>
            {" · "}
            <dd className="inline">
              {isCash ? "Cash on delivery" : "Online payment"}
            </dd>
          </div>
          {isCash && cashCollection && (
            <div>
              <dt className="inline font-semibold">Cash collected</dt>
              {" · "}
              <dd className="inline">
                {rupees(cashCollection.amount)} ·{" "}
                {date(cashCollection.collectedAt)}
                {(partner || admin) &&
                  (cashCollection.remittedAt
                    ? " · Remitted"
                    : " · Awaiting remittance")}
              </dd>
            </div>
          )}
          {isCash && !cashCollection && toDropoff && (
            <div>
              <dt className="inline font-semibold">
                Cash to collect at drop-off
              </dt>
              {" · "}
              <dd className="inline">{rupees(delivery.order.totalAmount)}</dd>
            </div>
          )}
        </dl>
        <p>
          {delivery.store.name} · {delivery.packageCount.toString()} packages
        </p>
        <p>
          {delivery.totalWeightGrams
            ? `${delivery.totalWeightGrams.div(1000)} kg`
            : "Weight incomplete"}{" "}
          ·{" "}
          {delivery.totalVolumeCm3
            ? `${delivery.totalVolumeCm3} cm³`
            : "Dimensions incomplete"}
        </p>
        {delivery.currentDeliveryPartner && (
          <p>Delivery partner {delivery.currentDeliveryPartner.name}</p>
        )}
        {pickup && (
          <>
            <p>Pickup {address(delivery.pickupAddressSnapshot)}</p>
            <DeliveryContact snapshot={delivery.pickupAddressSnapshot} />
          </>
        )}
        {toDropoff && (
          <DeliveryContact snapshot={delivery.dropoffAddressSnapshot} />
        )}
        {pickup &&
          ["RETURN_REQUIRED", "RETURNING_TO_STORE"].includes(status) && (
            <p>
              {
                delivery.deliveryStatusHistoryByDelivery.find(
                  (row) => row.newStatus === "RETURN_REQUIRED",
                )?.reason
              }
            </p>
          )}
        {(buyer || toDropoff || admin) && (
          <p>Delivery address {address(delivery.dropoffAddressSnapshot)}</p>
        )}
        {pickup && delivery.pickupInstructions && (
          <p>{delivery.pickupInstructions}</p>
        )}
        {pickup &&
          delivery.pickupLatitude !== null &&
          delivery.pickupLongitude !== null && (
            <a
              className="underline"
              href={navigation(
                delivery.pickupLatitude,
                delivery.pickupLongitude,
              )}
              target="_blank"
              rel="noreferrer"
            >
              Open pickup location
            </a>
          )}
        {toDropoff &&
          delivery.dropoffLatitude !== null &&
          delivery.dropoffLongitude !== null && (
            <a
              className="underline"
              href={navigation(
                delivery.dropoffLatitude,
                delivery.dropoffLongitude,
              )}
              target="_blank"
              rel="noreferrer"
            >
              Open delivery location
            </a>
          )}
      </section>
      {seller && status === "PENDING_ASSIGNMENT" && (
        <section className="panel space-y-3">
          <h2 className="font-semibold">Packed shipment measurements</h2>
          <DeliveryForm
            id={delivery.id}
            operation="measure"
            label="Confirm measurements"
          >
            <Text
              name="totalWeightGrams"
              title="Total measured weight in grams"
            />
            <Text name="totalVolumeCm3" title="Total measured volume in cm³" />
          </DeliveryForm>
        </section>
      )}
      {buyer && tracking && <TrackingRefresh />}
      {buyer && tracking && !latest && (
        <p className="panel">
          The delivery partner has no recent shared location.
        </p>
      )}
      {latest && (
        <section className="panel space-y-2">
          <h2 className="font-semibold">Last shared location</h2>
          <p>{date(latest.receivedAt)}</p>
          <LocationMap lat={latest.latitude} lng={latest.longitude} />
        </section>
      )}
      {partner && active.includes(status) && (
        <section className="panel space-y-3">
          {next[status] && (
            <DeliveryForm
              id={delivery.id}
              operation="advance"
              label={next[status]}
              hidden={{ expected: status }}
            >
              {["EN_ROUTE_TO_PICKUP", "OUT_FOR_DELIVERY"].includes(status) && (
                <Text
                  name="reason"
                  title="Arrival exception reason if GPS is unavailable or outside the radius"
                  required={false}
                />
              )}
            </DeliveryForm>
          )}
          {status !== "DELIVERY_FAILED" && <LocationForm id={delivery.id} />}
          {verify && (
            <DeliveryForm
              id={delivery.id}
              operation="verify-code"
              label={
                verify === "PICKUP"
                  ? "Verify pickup"
                  : verify === "DROPOFF"
                    ? isCash
                      ? "Record cash and complete delivery"
                      : "Complete delivery"
                    : "Verify return"
              }
              hidden={{ type: verify }}
            >
              <label className="grid gap-1">
                Verification code
                <input
                  name="code"
                  inputMode="numeric"
                  required
                  pattern="[0-9]{6}"
                  maxLength={6}
                  className={inputClass}
                />
              </label>
              {verify === "DROPOFF" && isCash && (
                <label>
                  <input name="cashConfirmed" type="checkbox" required />{" "}
                  Collected {rupees(delivery.order.totalAmount)} in cash
                </label>
              )}
            </DeliveryForm>
          )}
        </section>
      )}
      {(proofType || proofs.length > 0) && (
        <section className="panel space-y-3">
          <h2 className="font-semibold">Delivery proof</h2>
          {proofs.map((proof) => (
            <p key={proof.id}>
              <a
                href={`/api/delivery-proofs/${proof.id}`}
                className="underline"
              >
                {label(proof.proofType)}
              </a>
              {proof.notes && ` · ${proof.notes}`}
            </p>
          ))}
          {proofType &&
            !proofs.some((proof) => proof.proofType === proofType) && (
              <DeliveryForm
                id={delivery.id}
                operation="proof"
                label="Upload optional photo"
                hidden={{ type: proofType }}
              >
                <input
                  type="file"
                  name="file"
                  aria-label="Delivery proof photo"
                  accept="image/jpeg,image/png,image/webp"
                  required
                />
                <Text name="notes" title="Photo notes" required={false} />
              </DeliveryForm>
            )}
        </section>
      )}
      {(pickCode || dropCode || returnCode) && (
        <section className="panel space-y-3">
          <h2 className="font-semibold">Development handover verification</h2>
          <DeliveryForm
            id={delivery.id}
            operation="issue-code"
            label={
              pickCode
                ? "Generate pickup code"
                : dropCode
                  ? "Generate delivery code"
                  : "Complete inspection and generate return code"
            }
            hidden={{
              type: pickCode ? "PICKUP" : dropCode ? "DROPOFF" : "RETURN",
            }}
          >
            {returnCode &&
              delivery.order.orderItemByOrder.map((item) => (
                <fieldset
                  className="flex flex-wrap gap-2 rounded border p-2"
                  key={item.id}
                >
                  <legend>
                    {item.productName} · {item.quantity} packages
                  </legend>
                  {["sellable", "damaged", "missing"].map((kind) => (
                    <label className="grid gap-1" key={kind}>
                      {label(kind)}
                      <input
                        name={`${kind}:${item.id}`}
                        className={inputClass}
                        type="number"
                        min={0}
                        max={item.quantity}
                        defaultValue={0}
                        required
                      />
                    </label>
                  ))}
                </fieldset>
              ))}
          </DeliveryForm>
        </section>
      )}
      {admin && (
        <section className="panel space-y-3">
          <h2 className="font-semibold">Dispatch and incidents</h2>
          {["DELIVERED", "RETURNED_TO_STORE", "DELIVERY_FAILED"].includes(
            status,
          ) && (
            <details>
              <summary>Record approved delivery expense</summary>
              <DeliveryForm
                id={delivery.id}
                operation="expense"
                label="Post expense"
                hidden={{ idempotencyKey: randomUUID() }}
              >
                <Text name="amount" title="Amount in INR" />
                <Text name="description" title="Expense reason" />
              </DeliveryForm>
            </details>
          )}

          {profitability && estimate && (
            <div
              className={
                profitability.margin.lt(0)
                  ? "market-warning"
                  : "rounded border p-3"
              }
            >
              <p>
                Customer delivery charge {rupees(delivery.deliveryCharge)} ·
                Estimated partner payout {rupees(estimate)}
              </p>
              <p>
                {profitability.feeKnown
                  ? `Attributable payment expense ${rupees(profitability.fee)}`
                  : "Payment expense estimate unavailable"}
              </p>
              <p>
                Estimated contribution {rupees(profitability.margin)}
                {profitability.margin.lt(0) ? " · Potential loss" : ""}
              </p>
            </div>
          )}
          {status === "PENDING_ASSIGNMENT" &&
            (available.length ? (
              <DeliveryForm
                operation="offer"
                id={delivery.id}
                label="Offer to partner"
              >
                <label className="grid gap-1">
                  Eligible partner
                  <select name="partnerId" className={inputClass} required>
                    {available.map((row) => (
                      <option key={row.userId} value={row.userId}>
                        {row.name} · {label(row.vehicleType)} ·{" "}
                        {row.kilometres.toFixed(1)} km
                      </option>
                    ))}
                  </select>
                </label>
              </DeliveryForm>
            ) : (
              <p>
                No eligible partner with recent location and sufficient
                capacity.
              </p>
            ))}
          {!delivery.pickedUpAt &&
            [
              "OFFERED",
              "ASSIGNED",
              "EN_ROUTE_TO_PICKUP",
              "ARRIVED_AT_PICKUP",
              "DELIVERY_FAILED",
            ].includes(status) && (
              <DeliveryForm
                id={delivery.id}
                operation="reassign"
                label="Release for reassignment"
              >
                <Text name="reason" title="Reason" />
              </DeliveryForm>
            )}
          {status === "DELIVERY_FAILED" && delivery.pickedUpAt && (
            <DeliveryForm
              id={delivery.id}
              operation="return"
              label="Request store return"
            >
              <Text name="reason" title="Return instructions" />
            </DeliveryForm>
          )}
          {delivery.deliveryAssignmentByDelivery?.map((row) => (
            <p key={row.id}>
              {row.deliveryPartner.name} · {label(row.status)} ·{" "}
              {rupees(row.offeredPayout)}
            </p>
          ))}
        </section>
      )}
      <section className="panel space-y-3">
        <h2 className="font-semibold">Delivery timeline</h2>
        <ol className="space-y-2">
          {delivery.deliveryStatusHistoryByDelivery.map((row) => (
            <li key={row.id}>
              {label(row.newStatus)} · {date(row.createdAt)}
            </li>
          ))}
        </ol>
      </section>
      <section className="panel space-y-3">
        <h2 className="font-semibold">Delivery issues</h2>
        {delivery.deliveryIssueByDelivery.map((issue) => (
          <article key={issue.id} className="rounded border p-3">
            <p>
              {label(issue.issueType)} · {label(issue.status)}
            </p>
            <p>{issue.description}</p>
            {issue.resolution && <p>{issue.resolution}</p>}
            {admin && issue.status !== "RESOLVED" && (
              <DeliveryForm
                id={delivery.id}
                operation="resolve"
                label="Resolve issue"
                hidden={{ issueId: issue.id }}
              >
                <Text name="resolution" title="Resolution" />
              </DeliveryForm>
            )}
          </article>
        ))}
        {!admin && (
          <details>
            <summary>Report an issue</summary>
            <DeliveryForm
              id={delivery.id}
              operation="report"
              label="Report issue"
            >
              <label className="grid gap-1">
                Issue
                <select name="issueType" className={inputClass}>
                  {issueTypes.map((value) => (
                    <option value={value} key={value}>
                      {label(value)}
                    </option>
                  ))}
                </select>
              </label>
              <Text name="description" title="Description" />
            </DeliveryForm>
          </details>
        )}
      </section>
    </div>
  );
}

export async function PartnerPage({
  role,
  id,
  mode = "verification",
  searchParams,
}: {
  role: "ADMIN" | "DELIVERY_PERSON";
  id?: string;
  searchParams?: Promise<Query>;
  mode?: "verification" | "vehicle";
}) {
  const actor = await dashboardUser(role);
  if (id && !idSchema.safeParse(id).success) notFound();
  const admin = role === "ADMIN";
  if (admin && !id) {
    const query = (await searchParams) ?? {};
    const { page, pageSize, skip } = pageQuery(query);
    const rows = await db.deliveryPersonProfile.findMany({
      select: {
        userId: true,
        vehicleType: true,
        availabilityStatus: true,
        verificationStatus: true,
        user: { select: { name: true } },
      },
      orderBy: [{ updatedAt: "desc" }, { userId: "desc" }],
      skip,
      take: pageSize + 1,
    });
    return (
      <div className="wrap space-y-3 py-8">
        <h1 className="text-3xl font-bold">Delivery partners</h1>
        {rows.slice(0, pageSize).map((row) => (
          <article className="panel" key={row.userId}>
            <Link
              href={`/admin/delivery-partners/${row.userId}`}
              className="underline"
            >
              {row.user.name}
            </Link>
            <p>
              {label(row.verificationStatus)} · {label(row.availabilityStatus)}{" "}
              · {row.vehicleType && label(row.vehicleType)}
            </p>
          </article>
        ))}
        <PageLinks
          result={{ page, hasNext: rows.length > pageSize }}
          query={query}
        />
      </div>
    );
  }
  const userId = admin ? id! : actor.id;
  const [profile, docs] = await Promise.all([
    db.deliveryPersonProfile.findUnique({
      where: { userId },
      omit: { drivingLicenseNumber: true },
      include: { user: { select: { name: true } } },
    }),
    db.tradeImage.findMany({
      where: { kind: { startsWith: "delivery-document-" }, resourceId: userId },
      select: { id: true, kind: true },
    }),
  ]);
  if (!profile) notFound();
  return (
    <div className="wrap space-y-4 py-8">
      <h1 className="text-3xl font-bold">
        {admin
          ? profile.user.name
          : mode === "vehicle"
            ? "Vehicle"
            : "Delivery verification"}
      </h1>
      <section className="panel space-y-3">
        <p>
          {label(profile.verificationStatus)} ·{" "}
          {label(profile.availabilityStatus)}
        </p>
        {profile.rejectionReason && <p>{profile.rejectionReason}</p>}
        <p>
          {profile.vehicleType
            ? label(profile.vehicleType)
            : "Vehicle not configured"}{" "}
          · {profile.serviceRadiusKm} km service radius
        </p>
        {!admin && (
          <nav className="flex gap-3">
            <Link className="underline" href="/delivery/profile">
              Profile and address
            </Link>
            <Link className="underline" href="/delivery/vehicle">
              Vehicle
            </Link>
            <Link className="underline" href="/delivery/verification">
              Verification
            </Link>
          </nav>
        )}
      </section>
      {(mode === "vehicle" || admin) && (
        <section className="panel space-y-3">
          <h2 className="font-semibold">Vehicle details</h2>
          <DeliveryForm
            id={admin ? userId : undefined}
            operation="vehicle"
            label="Save vehicle"
          >
            <label className="grid gap-1">
              Vehicle type
              <select
                required
                name="vehicleType"
                className={inputClass}
                defaultValue={
                  profile.vehicleType ?? Object.values(VehicleType)[0]
                }
              >
                {Object.values(VehicleType).map((type) => (
                  <option key={type} value={type}>
                    {label(type)}
                  </option>
                ))}
              </select>
            </label>
            <label className="grid gap-1">
              Registration number
              <input
                className={inputClass}
                name="vehicleNumber"
                maxLength={32}
                defaultValue={profile.vehicleNumber ?? ""}
              />
            </label>
            <label className="grid gap-1">
              Service radius in kilometres
              <input
                className={inputClass}
                name="serviceRadiusKm"
                type="number"
                min={1}
                max={100}
                required
                defaultValue={profile.serviceRadiusKm}
              />
            </label>
            {admin && (
              <>
                <label className="grid gap-1">
                  Verified vehicle load in kg
                  <input
                    className={inputClass}
                    name="maximumLoadKg"
                    defaultValue={profile.maximumLoadKg?.toString()}
                  />
                </label>
                <label className="grid gap-1">
                  Verified vehicle volume in cm³
                  <input
                    className={inputClass}
                    name="maximumLoadVolumeCm3"
                    defaultValue={profile.maximumLoadVolumeCm3?.toString()}
                  />
                </label>
              </>
            )}
          </DeliveryForm>
        </section>
      )}
      {(mode === "verification" || admin) && (
        <section className="panel space-y-3">
          <h2 className="font-semibold">Private verification documents</h2>
          {docs.map((row) => (
            <p key={row.id}>
              <a
                className="underline"
                href={`/api/delivery-documents/${row.id}`}
              >
                {label(row.kind.replace("delivery-document-", ""))} image
              </a>
            </p>
          ))}
          {admin ? (
            <DeliveryForm
              id={userId}
              operation="review"
              label="Record decision"
            >
              <label className="grid gap-1">
                Decision
                <select className={inputClass} name="decision">
                  {["VERIFIED", "REJECTED", "SUSPENDED"].map((value) => (
                    <option key={value} value={value}>
                      {label(value)}
                    </option>
                  ))}
                </select>
              </label>
              <Text
                name="reason"
                title="Reason for rejection or suspension"
                required={false}
              />
            </DeliveryForm>
          ) : (
            <>
              <DeliveryForm
                operation="document"
                label="Upload or replace image"
              >
                <label className="grid gap-1">
                  Document
                  <select className={inputClass} name="type">
                    {documentTypes.map((value) => (
                      <option key={value} value={value}>
                        {label(value)}
                      </option>
                    ))}
                  </select>
                </label>
                <input
                  type="file"
                  name="file"
                  aria-label="Verification image"
                  accept="image/jpeg,image/png,image/webp"
                  required
                />
              </DeliveryForm>
              <DeliveryForm
                operation="request-verification"
                label="Submit for review"
              />
            </>
          )}
        </section>
      )}
    </div>
  );
}

export async function PolicyPage({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  await dashboardUser("ADMIN");
  const query = await searchParams;
  const { page, pageSize, skip } = pageQuery(query);
  const [capacities, policies] = await Promise.all([
    db.vehicleCapacity.findMany({ orderBy: { vehicleType: "asc" } }),
    db.deliveryPayoutPolicy.findMany({
      orderBy: [{ effectiveFrom: "desc" }, { id: "desc" }],
      skip,
      take: pageSize + 1,
    }),
  ]);
  function vehicles(optional = false) {
    return (
      <label className="grid gap-1">
        Vehicle category
        <select name="vehicleType" className={inputClass}>
          {optional && <option value="">All categories</option>}
          {Object.values(VehicleType).map((value) => (
            <option value={value} key={value}>
              {label(value)}
            </option>
          ))}
        </select>
      </label>
    );
  }
  return (
    <div className="wrap space-y-4 py-8">
      <h1 className="text-3xl font-bold">
        Vehicle capacity and payout policies
      </h1>
      <section className="panel space-y-3">
        <h2 className="font-semibold">Vehicle capacity</h2>
        {capacities.map((row) => (
          <p key={row.id}>
            {label(row.vehicleType)} · {row.maximumWeightKg.toString()} kg ·{" "}
            {row.maximumVolumeCm3.toString()} cm³ ·{" "}
            {row.active ? "Active" : "Inactive"}
          </p>
        ))}
        <DeliveryForm operation="capacity" label="Save capacity">
          {vehicles()}
          <Text name="maximumWeightKg" title="Maximum load in kg" />
          <Text name="maximumVolumeCm3" title="Maximum volume in cm³" />
          <label>
            <input type="checkbox" name="active" defaultChecked /> Active
          </label>
        </DeliveryForm>
      </section>
      <section className="panel space-y-3">
        <h2 className="font-semibold">Versioned payout rules</h2>
        {policies.slice(0, pageSize).map((row) => (
          <p key={row.id}>
            {row.name} · Version {row.version} ·{" "}
            {row.vehicleType ? label(row.vehicleType) : "All categories"} ·{" "}
            {row.active && !row.effectiveTo ? "Active" : "Inactive"} · Base{" "}
            {rupees(row.basePayout)}
          </p>
        ))}
        <PageLinks
          result={{ page, hasNext: policies.length > pageSize }}
          query={query}
        />
        <DeliveryForm operation="payout-policy" label="Save policy version">
          <Text name="name" title="Policy name" />
          {vehicles(true)}
          {[
            ["basePayout", "Base payment"],
            ["pickupDistanceRate", "Pickup rate per km"],
            ["deliveryDistanceRate", "Delivery rate per km"],
            ["weightRate", "Weight rate per kg"],
            ["minimumPayout", "Minimum payout"],
            ["maximumPayout", "Maximum payout"],
          ].map(([name, title]) => (
            <Text key={name} name={name} title={title} />
          ))}
          <label>
            <input type="checkbox" name="active" /> Activate this version
          </label>
          <details>
            <summary>Preview payout for a shipment</summary>
            <div className="grid gap-2">
              <Text
                name="pickupKm"
                title="Pickup distance in km"
                required={false}
              />
              <Text
                name="deliveryKm"
                title="Delivery distance in km"
                required={false}
              />
              <Text
                name="weightKg"
                title="Shipment weight in kg"
                required={false}
              />
              <button
                name="intent"
                value="preview"
                className="button button-outline"
              >
                Calculate preview
              </button>
            </div>
          </details>
        </DeliveryForm>
      </section>
    </div>
  );
}

const balanceStatus = (status: string, availableAt: Date) =>
  status === "PENDING" && availableAt <= new Date()
    ? "Available"
    : label(status);
export async function PartnerFinance({
  role,
  section,
  id,
  searchParams,
}: {
  role: "DELIVERY_PERSON" | "WHOLESALER";
  section: "earnings" | "payouts" | "finance" | "settlements";
  id?: string;
  searchParams?: Promise<Query>;
}) {
  const actor = await dashboardUser(role);
  if (id && !idSchema.safeParse(id).success) notFound();
  const query = (await searchParams) ?? {};
  const { page, pageSize, skip } = pageQuery(query);
  const window = { skip: id ? 0 : skip, take: id ? 1 : pageSize + 1 };
  const seller = role === "WHOLESALER";
  const settlements = section === "settlements" || section === "payouts";
  const now = new Date();
  const today = new Date(
    `${new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata", year: "numeric", month: "2-digit", day: "2-digit" }).format(now)}T00:00:00+05:30`,
  );
  const weekStart = new Date(
    today.getTime() -
      ((new Date(today.getTime() + 19_800_000).getUTCDay() + 6) % 7) *
        86400_000,
  );
  const monthStart = new Date(
    today.getTime() -
      (new Date(today.getTime() + 19_800_000).getUTCDate() - 1) * 86400_000,
  );
  const [rows, batches, counts] = await Promise.all([
    settlements
      ? []
      : seller
        ? db.sellerPayable.findMany({
            where: { wholesalerId: actor.id, id },
            include: {
              order: { select: { orderNumber: true } },
              store: { select: { name: true } },
            },
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            ...window,
          })
        : db.deliveryEarning.findMany({
            where: { deliveryPartnerId: actor.id, id },
            include: {
              delivery: { select: { deliveryNumber: true } },
              assignment: {
                select: {
                  estimatedPickupDistanceKm: true,
                  estimatedDeliveryDistanceKm: true,
                },
              },
            },
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            ...window,
          }),
    settlements
      ? db.settlement.findMany({
          where: { recipientUserId: actor.id, id },
          include: {
            settlementItemBySettlement: id
              ? { select: { id: true, amount: true } }
              : false,
          },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          ...window,
        })
      : [],
    !seller && !settlements && !id
      ? Promise.all([
          ...[today, weekStart, monthStart].map((start) =>
            db.deliveryEarning
              .aggregate({
                where: {
                  deliveryPartnerId: actor.id,
                  createdAt: { gte: start },
                },
                _sum: { netAmount: true },
              })
              .then((amount) => amount._sum.netAmount),
          ),
          db.deliveryEarning.count({ where: { deliveryPartnerId: actor.id } }),
        ])
      : [],
  ]);
  const balanceGroups = settlements
    ? []
    : seller
      ? await db.sellerPayable.groupBy({
          by: ["status"],
          where: { wholesalerId: actor.id },
          _sum: { netPayableAmount: true },
        })
      : await db.deliveryEarning.groupBy({
          by: ["status"],
          where: { deliveryPartnerId: actor.id },
          _sum: { netAmount: true },
        });
  if (id && !rows.length && !batches.length) notFound();
  const root = seller ? "/wholesaler" : "/delivery";
  return (
    <div className="wrap space-y-4 py-8">
      <h1 className="text-3xl font-bold">
        {seller
          ? settlements
            ? "Seller settlements"
            : "Seller finance"
          : settlements
            ? "Payouts"
            : "Delivery earnings"}
      </h1>
      <nav className="flex gap-3">
        <Link
          className="underline"
          href={`${root}/${seller ? "finance" : "earnings"}`}
        >
          {seller ? "Seller payables" : "Delivery earnings"}
        </Link>
        <Link
          className="underline"
          href={`${root}/${seller ? "settlements" : "payouts"}`}
        >
          Settlement history
        </Link>
      </nav>
      {counts.length > 0 && (
        <section className="grid grid-cols-2 gap-3 md:grid-cols-4">
          {["Today", "This week", "This month", "Completed deliveries"].map(
            (title, i) => (
              <div className="panel" key={title}>
                <p>{title}</p>
                <strong>
                  {i === 3
                    ? String(counts[i])
                    : rupees(String(counts[i] ?? "0"))}
                </strong>
              </div>
            ),
          )}
        </section>
      )}
      {!!balanceGroups.length && (
        <section className="panel">
          {balanceGroups.map((group) => (
            <p key={group.status}>
              {label(group.status)} ·{" "}
              {rupees(
                String(
                  "netAmount" in group._sum
                    ? (group._sum.netAmount ?? 0)
                    : (group._sum.netPayableAmount ?? 0),
                ),
              )}
            </p>
          ))}
        </section>
      )}
      {!rows.length && !batches.length && (
        <p className="panel">No financial records yet.</p>
      )}
      {rows.slice(0, pageSize).map((row) => (
        <article className="panel space-y-2" key={row.id}>
          <p className="font-semibold">
            {"order" in row
              ? `${row.store.name} · ${row.order.orderNumber}`
              : row.delivery.deliveryNumber}
          </p>
          <p>
            {rupees("netAmount" in row ? row.netAmount : row.netPayableAmount)}{" "}
            · {balanceStatus(row.status, row.availableAt)}
          </p>
          {"assignment" in row && (
            <p>
              Pickup {row.assignment.estimatedPickupDistanceKm.toString()} km ·
              Delivery {row.assignment.estimatedDeliveryDistanceKm.toString()}{" "}
              km
            </p>
          )}
          {!seller && !id && (
            <Link className="underline" href={`/delivery/earnings/${row.id}`}>
              View earning
            </Link>
          )}
        </article>
      ))}
      {batches.slice(0, pageSize).map((batch) => (
        <article className="panel space-y-2" key={batch.id}>
          <p className="font-semibold">{batch.settlementNumber}</p>
          <p>
            {rupees(batch.netAmount)} · {label(batch.status)} ·{" "}
            {date(batch.requestedAt)}
          </p>
          {seller && !id && (
            <Link
              className="underline"
              href={`/wholesaler/settlements/${batch.id}`}
            >
              View settlement
            </Link>
          )}
          {id &&
            batch.settlementItemBySettlement.map((item) => (
              <p key={item.id}>{rupees(item.amount)}</p>
            ))}
        </article>
      ))}
      {!id && (
        <PageLinks
          result={{ page, hasNext: rows.length + batches.length > pageSize }}
          query={query}
        />
      )}
    </div>
  );
}

export async function AdminFinance({
  section = "summary",
  searchParams,
}: {
  section?: string;
  searchParams?: Promise<Query>;
}) {
  const actor = await dashboardUser("ADMIN");
  if (
    ![
      "summary",
      "revenue",
      "expenses",
      "settlements",
      "ledger",
      "reconciliation",
      "products",
      "cash",
    ].includes(section)
  )
    notFound();
  const query = (await searchParams) ?? {};
  const { page, pageSize, skip } = pageQuery(query);
  const window = { skip, take: pageSize + 1 };
  const from = queryValue(query, "from"),
    through = queryValue(query, "through");
  const summary = ["summary", "revenue", "expenses"].includes(section)
    ? await financeSummary(actor, financeDates(from, through))
    : null;
  const totalExpense = summary
    ? summary.expenses.plus(summary.fees).plus(summary.otherExpenses)
    : decimal(0);
  const chartMaximum = Math.max(
    summary?.revenue.toNumber() ?? 0,
    totalExpense.toNumber(),
    1,
  );
  const [batches, recipients, ledger, discrepancies, cash] = await Promise.all([
    section === "settlements"
      ? db.settlement.findMany({
          include: {
            recipientUser: { select: { name: true } },
            _count: { select: { settlementItemBySettlement: true } },
          },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          ...window,
        })
      : [],
    section === "settlements"
      ? db.user.findMany({
          where: {
            status: "ACTIVE",
            role: { in: ["WHOLESALER", "DELIVERY_PERSON"] },
          },
          select: { id: true, name: true, role: true },
          orderBy: { name: "asc" },
          take: 100,
        })
      : [],
    section === "ledger"
      ? db.ledgerTransaction.findMany({
          include: {
            ledgerEntryByTransaction: {
              include: { account: { select: { code: true } } },
            },
          },
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          ...window,
        })
      : [],
    section === "reconciliation" ? reconcileLedger() : [],
    section === "cash"
      ? db.cashCollection.findMany({
          include: {
            delivery: { select: { deliveryNumber: true } },
            deliveryPartner: { select: { name: true } },
          },
          orderBy: [{ collectedAt: "desc" }, { id: "desc" }],
          ...window,
        })
      : [],
  ]);
  const products =
    section === "products" ? await deliveryUnitEconomics(actor, window) : [];
  const metrics = summary
    ? ([
        ["Gross merchandise value", summary.merchandise],
        ["Customer payments collected", summary.collected],
        ["Refunds processed", summary.refunds],
        ["Gross delivery charges", summary.grossDeliveryCharges],
        ["Recognized delivery revenue", summary.revenue],
        ["Delivery partner expense", summary.expenses],
        ["Payment processing expense", summary.fees],
        ["Other delivery expense", summary.otherExpenses],
        ["Contribution margin", summary.margin],
        ["Seller ledger payable", summary.sellerPayable],
        ["Partner ledger payable", summary.partnerPayable],
        ["Cash held by partners", summary.cashHeld],
      ] as const)
    : [];
  return (
    <div className="wrap space-y-4 py-8">
      <h1 className="text-3xl font-bold">Platform finance</h1>
      <nav className="flex flex-wrap gap-2">
        {[
          "summary",
          "revenue",
          "expenses",
          "settlements",
          "ledger",
          "reconciliation",
          "products",
          "cash",
        ].map((item) => (
          <Link
            className="button button-outline"
            key={item}
            href={
              item === "summary" ? "/admin/finance" : `/admin/finance/${item}`
            }
          >
            {label(item)}
          </Link>
        ))}
      </nav>
      {summary && (
        <form method="get" className="panel flex flex-wrap items-end gap-3">
          <label className="grid gap-1">
            From
            <input
              type="date"
              name="from"
              defaultValue={from}
              className={inputClass}
            />
          </label>
          <label className="grid gap-1">
            Through
            <input
              type="date"
              name="through"
              min={from || undefined}
              defaultValue={through}
              className={inputClass}
            />
          </label>
          <button className="button button-outline">Apply date range</button>
        </form>
      )}
      {summary && (
        <dl className="grid grid-cols-2 gap-3 md:grid-cols-3">
          {metrics.map(([title, value]) => (
            <div className="panel" key={title}>
              <dt>{title}</dt>
              <dd className="font-semibold">{rupees(value)}</dd>
            </div>
          ))}
        </dl>
      )}
      {summary && (
        <section className="panel space-y-3">
          <h2 className="font-semibold">
            Recognized revenue and attributable expenses
          </h2>
          <p>Delivery revenue {rupees(summary.revenue)}</p>
          <meter
            className="w-full"
            min={0}
            max={chartMaximum}
            value={Math.max(0, summary.revenue.toNumber())}
          />
          <p>Variable expenses {rupees(totalExpense)}</p>
          <meter
            className="w-full"
            min={0}
            max={chartMaximum}
            value={Math.max(0, totalExpense.toNumber())}
          />
          <p>
            Outstanding payables and held cash show current balances. Other
            totals follow the date range.
          </p>
          <p>Loss-making delivered shipments {summary.lossCount.toString()}</p>
          {summary.routes.map((row) => (
            <p key={`${row.pickup}:${row.dropoff}`}>
              {row.pickup} → {row.dropoff} · {row.deliveries.toString()}{" "}
              shipments · {rupees(row.loss)}
            </p>
          ))}
        </section>
      )}
      {section === "settlements" && (
        <section className="panel space-y-3">
          <h2 className="font-semibold">Create a settlement batch</h2>
          <DeliveryForm
            operation="settlement-create"
            label="Create batch"
            hidden={{ idempotencyKey: randomUUID() }}
          >
            <label className="grid gap-1">
              Recipient
              <select name="recipientId" className={inputClass} required>
                {recipients.map((row) => (
                  <option key={row.id} value={row.id}>
                    {row.name} · {label(row.role)}
                  </option>
                ))}
              </select>
            </label>
          </DeliveryForm>
        </section>
      )}
      {batches.slice(0, pageSize).map((batch) => (
        <article className="panel space-y-2" key={batch.id}>
          <p>
            {batch.recipientUser.name} · {batch.settlementNumber}
          </p>
          <p>
            {rupees(batch.netAmount)} · {label(batch.status)} ·{" "}
            {batch._count.settlementItemBySettlement} items
          </p>
          {settlementSimulation() &&
            !["COMPLETED", "CANCELLED"].includes(batch.status) && (
              <DeliveryForm
                id={batch.id}
                operation="settlement-simulate"
                label="Apply simulated outcome"
              >
                <label className="grid gap-1">
                  Outcome
                  <select name="result" className={inputClass}>
                    {["success", "failure", "pending", "cancel"].map(
                      (value) => (
                        <option value={value} key={value}>
                          {label(value)}
                        </option>
                      ),
                    )}
                  </select>
                </label>
              </DeliveryForm>
            )}
        </article>
      ))}
      {section === "ledger" &&
        ledger.slice(0, pageSize).map((event) => (
          <article className="panel space-y-2" key={event.id}>
            <p className="font-semibold">
              {label(event.eventType)} · {date(event.createdAt)}
            </p>
            {event.eventType === "DELIVERY_EXPENSE_ADJUSTMENT" && (
              <details>
                <summary>Reverse this expense</summary>
                <DeliveryForm
                  id={event.id}
                  operation="reverse-expense"
                  label="Post reversal"
                >
                  <Text name="description" title="Reversal reason" />
                </DeliveryForm>
              </details>
            )}
            {event.ledgerEntryByTransaction.map((row) => (
              <p key={row.id}>
                {label(row.account.code)} · Debit {rupees(row.debitAmount)} ·
                Credit {rupees(row.creditAmount)}
              </p>
            ))}
          </article>
        ))}
      {section === "reconciliation" && (
        <section className="panel space-y-2">
          <p>{discrepancies.length} ledger discrepancies found.</p>
          {discrepancies.map((row) => (
            <p className="break-all text-sm" key={`${row.kind}:${row.id}`}>
              {label(row.kind)} · {row.id} · {rupees(row.difference)}
            </p>
          ))}
          <DeliveryForm operation="reconcile" label="Run reconciliation" />
        </section>
      )}
      {section === "products" && (
        <section className="panel space-y-3">
          <h2 className="font-semibold">Product delivery charge economics</h2>
          <p>
            Shared payout and confirmed payment expense are allocated by package
            count. Historical contribution is an estimate.
          </p>
          <Link href="/admin/delivery-costs" className="underline">
            Review future delivery charges
          </Link>
          {products.length === 0 && <p>No delivered packages to report.</p>}
          {products.slice(0, pageSize).map((row) => (
            <article className="rounded border p-3" key={row.id}>
              <h3 className="font-semibold">{row.name}</h3>
              <p>
                Current charge {rupees(row.configuredCharge)} ·{" "}
                {row.packages.toString()} delivered packages
              </p>
              <p>
                Historical revenue {rupees(row.revenue)} · Payout expense{" "}
                {rupees(row.expense)} · Payment expense {rupees(row.fees)}
              </p>
              <p>
                Estimated contribution {rupees(row.contribution)} ·{" "}
                {row.losses.toString()} loss-making deliveries
              </p>
            </article>
          ))}
        </section>
      )}
      {cash.slice(0, pageSize).map((row) => (
        <article className="panel space-y-2" key={row.id}>
          <p>
            {row.deliveryPartner.name} · {row.delivery.deliveryNumber}
          </p>
          <p>
            {rupees(row.amount)} ·{" "}
            {row.remittedAt ? "Remitted" : "Held by partner"}
          </p>
          {!row.remittedAt && (
            <DeliveryForm
              id={row.id}
              operation="remit"
              label="Record cash remittance"
            />
          )}
        </article>
      ))}
      <PageLinks
        result={{
          page,
          hasNext:
            batches.length + ledger.length + cash.length + products.length >
            pageSize,
        }}
        query={query}
      />
    </div>
  );
}
