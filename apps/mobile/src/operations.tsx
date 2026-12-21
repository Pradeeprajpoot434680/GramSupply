import { useState } from "react";
import { ScrollView, Text, View } from "react-native";
import { deviceLocation } from "./location";
import { useData, useSession } from "./api";
import type { Listing, Page } from "./shop";
import {
  ActionState,
  Button,
  Card,
  DataState,
  Field,
  Heading,
  label,
  money,
  Pages,
  styles,
  useAction,
} from "./ui";

const pageSize = 20;
type Window<T> = { items: T[]; hasNext: boolean };
type Order = {
  id: string;
  orderNumber: string;
  status: string;
  totalAmount: string;
  paymentStatus: string;
  sellerSnapshot?: { name?: string };
  orderItemByOrder?: {
    id: string;
    productName: string;
    quantity: number;
    totalAmount: string;
  }[];
  checkout?: { paymentMethod: string };
  cancellationReviewStatus?: string | null;
  canCancel?: boolean;
  canRequestCancellation?: boolean;
  canReorder?: boolean;
  refunds?: { id: string; amount: string; status: string }[];
  deliveryByOrder?: { id: string; status: string }[];
};
const fulfillment: Record<string, [string, string]> = {
  PLACED: ["accept", "Accept order"],
  ACCEPTED: ["process", "Start processing"],
  PROCESSING: ["pack", "Mark packed"],
  PACKED: ["ready-for-pickup", "Ready for pickup"],
};

export function Orders({ openOrder }: { openOrder: (id: string) => void }) {
  const [page, setPage] = useState(1);
  const result = useData<Window<Order>>(
    `/api/mobile/orders?page=${page}&pageSize=${pageSize}`,
  );
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Heading title="Orders" />
      <DataState {...result} retry={result.reload} />
      {result.data?.items.length === 0 && (
        <Text style={styles.muted}>No orders on this page.</Text>
      )}
      {result.data?.items.map((order) => (
        <Card key={order.id}>
          <Text style={styles.title}>
            {order.sellerSnapshot?.name ?? "Wholesale order"}
          </Text>
          <Text style={styles.muted}>{order.orderNumber}</Text>
          <Text style={styles.text}>
            {label(order.status)} · {money(order.totalAmount)}
          </Text>
          <Text style={styles.muted}>
            Payment {label(order.paymentStatus).toLowerCase()}
          </Text>
          <Button
            label="View order"
            onPress={() => openOrder(order.id)}
            secondary
          />
        </Card>
      ))}
      <Pages
        page={page}
        next={result.data?.hasNext ?? false}
        change={setPage}
      />
    </ScrollView>
  );
}

export function OrderDetails({
  id,
  openDelivery,
}: {
  id: string;
  openDelivery: (id: string) => void;
}) {
  const { api, account } = useSession();
  const seller = account.user.role === "WHOLESALER";
  const path = seller ? `/api/wholesaler/orders/${id}` : `/api/orders/${id}`;
  const result = useData<Order>(`/api/mobile/orders/${id}`);
  const [reason, setReason] = useState("");
  const [showCancellation, setShowCancellation] = useState(false);
  const [outcome, setOutcome] = useState<string[]>([]);
  const order = result.data;
  const action = useAction();
  const stage = seller && order ? fulfillment[order.status] : undefined;
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Heading title="Order details" />
      <DataState {...result} retry={result.reload} />
      <ActionState {...action} />
      {order && (
        <Card>
          <Text style={styles.title}>
            {order.sellerSnapshot?.name ?? "Wholesale order"}
          </Text>
          <Text style={styles.muted}>{order.orderNumber}</Text>
          <Text style={styles.text}>
            {label(order.status)} · {money(order.totalAmount)}
          </Text>
          <Text style={styles.muted}>
            {order.checkout ? `${label(order.checkout.paymentMethod)} · ` : ""}
            Payment {label(order.paymentStatus).toLowerCase()}
          </Text>
          {order.orderItemByOrder?.map((item) => (
            <Text key={item.id} style={styles.text}>
              {item.productName} · {item.quantity} packages ·{" "}
              {money(item.totalAmount)}
            </Text>
          ))}
          {order.cancellationReviewStatus && (
            <Text style={styles.muted}>
              Cancellation review · {label(order.cancellationReviewStatus)}
            </Text>
          )}
          {order.refunds?.map((refund) => (
            <Text key={refund.id} style={styles.text}>
              Refund {money(refund.amount)} · {label(refund.status)}
            </Text>
          ))}
          {order.canReorder && (
            <Button
              label="Reorder"
              secondary
              disabled={action.busy}
              onPress={() =>
                void action.run(async () => {
                  const response = await api<{
                    added: number;
                    skipped: { name: string; reason: string }[];
                  }>(`/api/orders/${id}/reorder`, { body: {} });
                  setOutcome([
                    `${response.added} product lines added to your cart.`,
                    ...response.skipped.map(
                      (line) => `${line.name}: ${line.reason}`,
                    ),
                  ]);
                })
              }
            />
          )}
          {outcome.map((line, index) => (
            <Text key={index} style={styles.muted}>
              {line}
            </Text>
          ))}
          {(order.canCancel || order.canRequestCancellation) && (
            <>
              <Button
                label={
                  showCancellation
                    ? "Keep order"
                    : order.canCancel
                      ? "Cancel order"
                      : "Request cancellation"
                }
                secondary
                onPress={() => setShowCancellation(!showCancellation)}
              />
              {showCancellation && (
                <>
                  <Field
                    label="Cancellation reason"
                    value={reason}
                    onChangeText={setReason}
                    maxLength={500}
                  />
                  <Button
                    label="Submit cancellation"
                    disabled={action.busy || !reason.trim()}
                    onPress={() =>
                      void action.run(async () => {
                        if (order.canCancel)
                          await api(`/api/orders/${id}/cancel`, {
                            body: { expectedStatus: order.status, reason },
                          });
                        else
                          await api(
                            `/api/mobile/orders/${id}/cancellation-review`,
                            { body: { action: "request", reason } },
                          );
                        setShowCancellation(false);
                        setReason("");
                        result.reload();
                      }, "Cancellation submitted.")
                    }
                  />
                </>
              )}
            </>
          )}
          {stage && (
            <Button
              label={stage[1]}
              disabled={action.busy}
              onPress={() =>
                void action.run(async () => {
                  await api(`${path}/${stage[0]}`, { body: {} });
                  result.reload();
                })
              }
            />
          )}
          {order.deliveryByOrder?.[0] && (
            <Button
              label={seller ? "View shipment" : "Track delivery"}
              onPress={() => openDelivery(order.deliveryByOrder![0].id)}
              secondary
            />
          )}
        </Card>
      )}
    </ScrollView>
  );
}

function NewListing({
  storeId,
  onCreated,
}: {
  storeId: string;
  onCreated: () => void;
}) {
  const { api } = useSession();
  const [entry, setEntry] = useState("");
  const [q, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [product, pick] = useState<{ id: string; name: string; sku: string }>();
  const [price, setPrice] = useState("");
  const [stock, setStock] = useState("");
  const [minimum, setMinimum] = useState("1");
  const action = useAction();
  const results = useData<Page<{ id: string; name: string; sku: string }>>(
    q && !product
      ? `/api/trade/catalog/products?q=${encodeURIComponent(q)}&page=${page}`
      : null,
  );
  return (
    <Card>
      <Text style={styles.title}>Add a catalog product</Text>
      {!product && (
        <>
          <Field
            label="Product name or SKU"
            value={entry}
            onChangeText={setEntry}
          />
          <Button
            label="Find catalog products"
            secondary
            disabled={!entry.trim()}
            onPress={() => {
              setPage(1);
              setQuery(entry.trim());
            }}
          />
          <DataState {...results} retry={results.reload} />
          {results.data?.items.map((item) => (
            <Button
              key={item.id}
              label={`${item.name} · ${item.sku}`}
              secondary
              onPress={() => pick(item)}
            />
          ))}
          {results.data?.items.length === 0 && (
            <Text style={styles.muted}>No matching packages.</Text>
          )}
          <Pages
            page={page}
            next={(results.data?.pagination.totalPages ?? 0) > page}
            change={setPage}
          />
        </>
      )}
      {product && (
        <>
          <Text style={styles.text}>
            {product.name} · {product.sku}
          </Text>
          <Button
            label="Choose another package"
            secondary
            onPress={() => pick(undefined)}
            disabled={action.busy}
          />
          <Field
            label="Selling price per package"
            value={price}
            onChangeText={setPrice}
            keyboardType="decimal-pad"
          />
          <Field
            label="Initial stock"
            value={stock}
            onChangeText={setStock}
            keyboardType="number-pad"
          />
          <Field
            label="Minimum order quantity"
            value={minimum}
            onChangeText={setMinimum}
            keyboardType="number-pad"
          />
          <Button
            label="Create listing"
            disabled={
              action.busy ||
              !price.trim() ||
              !/^\d+$/.test(stock) ||
              !/^\d+$/.test(minimum)
            }
            onPress={() =>
              void action.run(async () => {
                await api(`/api/mobile/inventory/${storeId}/listings`, {
                  body: {
                    productId: product.id,
                    sellingPrice: price.trim(),
                    initialStock: stock,
                    minimumOrderQuantity: minimum,
                    lowStockThreshold: 5,
                  },
                });
                onCreated();
              })
            }
          />
        </>
      )}
      <ActionState {...action} />
    </Card>
  );
}

export function Inventory() {
  const { api } = useSession();
  const [page, setPage] = useState(1);
  const [storePage, setStorePage] = useState(1);
  const [store, selectStore] = useState<{ id: string; name: string }>();
  const [editing, setEditing] = useState<string>();
  const [adding, setAdding] = useState(false);
  const [quantity, setQuantity] = useState("");
  const stores = useData<Page<{ id: string; name: string }>>(
    store ? null : `/api/trade/stores/mine?page=${storePage}`,
  );
  const rows = useData<
    Page<Listing & { availableStock: number; reservedStock: number }>
  >(store ? `/api/trade/stores/${store.id}/inventory?page=${page}` : null);
  const action = useAction();
  return (
    <ScrollView
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <Heading
        title={store ? store.name : "My stores"}
        description={
          store
            ? "Checkout reserves stock and verified pickup deducts it. Add stock when packages arrive."
            : undefined
        }
      />
      <DataState {...stores} retry={stores.reload} />
      <DataState {...rows} retry={rows.reload} />
      <ActionState {...action} />
      {!store && (
        <>
          {stores.data?.items.length === 0 && (
            <Text style={styles.muted}>
              Create a store on the website to begin.
            </Text>
          )}
          {stores.data?.items.map((item) => (
            <Button
              key={item.id}
              label={item.name}
              secondary
              onPress={() => {
                setPage(1);
                selectStore(item);
              }}
            />
          ))}
          <Pages
            page={storePage}
            next={(stores.data?.pagination.totalPages ?? 0) > storePage}
            change={setStorePage}
          />
        </>
      )}
      {store && (
        <Button
          label="All stores"
          secondary
          onPress={() => {
            setEditing(undefined);
            selectStore(undefined);
            setAdding(false);
          }}
        />
      )}
      {store && (
        <Button
          label={adding ? "Close catalog search" : "Add product listing"}
          secondary
          onPress={() => setAdding(!adding)}
        />
      )}
      {store && adding && (
        <NewListing
          key={store.id}
          storeId={store.id}
          onCreated={() => {
            setAdding(false);
            setPage(1);
            rows.reload();
          }}
        />
      )}
      {rows.data?.items.map((row) => (
        <Card key={row.id}>
          <Text style={styles.title}>{row.product.name}</Text>
          <Text style={styles.muted}>
            {row.product.sku} · {money(row.sellingPrice)}
          </Text>
          <Text style={styles.text}>
            On hand {row.availableStock} · Reserved {row.reservedStock} ·
            Sellable {row.sellableStock}
          </Text>
          {editing === row.id ? (
            <>
              <Field
                label="Packages to add"
                keyboardType="number-pad"
                value={quantity}
                onChangeText={setQuantity}
              />
              <Button
                label="Confirm restock"
                disabled={
                  action.busy ||
                  !/^\d+$/.test(quantity) ||
                  Number(quantity) <= 0
                }
                onPress={() =>
                  void action.run(async () => {
                    await api(
                      `/api/mobile/inventory/${store!.id}/restock/${row.id}`,
                      {
                        body: {
                          quantity: Number(quantity),
                          reason: "Stock received",
                        },
                      },
                    );
                    setEditing(undefined);
                    rows.reload();
                  }, "Stock added.")
                }
              />
            </>
          ) : (
            <Button
              label="Add stock"
              secondary
              onPress={() => {
                setQuantity("");
                setEditing(row.id);
              }}
            />
          )}
        </Card>
      ))}
      {store && (
        <Pages
          page={page}
          next={(rows.data?.pagination.totalPages ?? 0) > page}
          change={setPage}
        />
      )}
    </ScrollView>
  );
}

type DeliveryListItem = {
  id: string;
  deliveryNumber: string;
  status: string;
  packageCount: string;
};
type Shipment = {
  id: string;
  deliveryNumber: string;
  status: string;
  pickedUpAt: string | null;
  store: { name: string };
  pickupAddressSnapshot: Record<string, unknown>;
  dropoffAddressSnapshot: Record<string, unknown>;
  order: Order;
  cashCollectionByDelivery: { amount: string; remittedAt: string | null }[];
};
type Offer = {
  id: string;
  offeredPayout: string;
  delivery: { deliveryNumber: string; store: { name: string } };
};

export function Deliveries({
  offers,
  openDelivery,
}: {
  offers: boolean;
  openDelivery: (id: string) => void;
}) {
  const { api } = useSession();
  const [page, setPage] = useState(1);
  const shipments = useData<Window<DeliveryListItem>>(
    offers ? null : `/api/mobile/deliveries?page=${page}&pageSize=${pageSize}`,
  );
  const assignments = useData<Window<Offer>>(
    offers ? `/api/mobile/offers?page=${page}&pageSize=${pageSize}` : null,
  );
  const action = useAction();
  const results = offers ? assignments : shipments;
  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Heading title={offers ? "Delivery offers" : "Deliveries"} />
      <DataState {...results} retry={results.reload} />
      <ActionState {...action} />
      {offers && (
        <Card>
          <View style={styles.row}>
            <Button
              label="Go available"
              onPress={() =>
                void action.run(
                  () => api("/api/mobile/availability", { body: "AVAILABLE" }),
                  "You are available.",
                )
              }
              disabled={action.busy}
            />
            <Button
              label="Go offline"
              onPress={() =>
                void action.run(
                  () => api("/api/mobile/availability", { body: "OFFLINE" }),
                  "You are offline.",
                )
              }
              disabled={action.busy}
              secondary
            />
          </View>
          <Button
            label="Share current location"
            disabled={action.busy}
            secondary
            onPress={() =>
              void action.run(async () => {
                const coords = await deviceLocation();
                await api("/api/mobile/location", { body: coords });
              }, "Location shared.")
            }
          />
        </Card>
      )}
      {results.data?.items.length === 0 && (
        <Text style={styles.muted}>
          {offers ? "No current offers." : "No deliveries on this page."}
        </Text>
      )}
      {assignments.data?.items.map((offer) => (
        <Card key={offer.id}>
          <Text style={styles.title}>{offer.delivery.store.name}</Text>
          <Text style={styles.muted}>{offer.delivery.deliveryNumber}</Text>
          <Text style={styles.text}>
            Estimated earnings {money(offer.offeredPayout)}
          </Text>
          <View style={styles.row}>
            {(["accept", "decline"] as const).map((decision) => (
              <Button
                key={decision}
                label={label(decision)}
                secondary={decision === "decline"}
                disabled={action.busy}
                onPress={() =>
                  void action.run(
                    async () => {
                      await api(`/api/mobile/offers/${offer.id}`, {
                        body: decision,
                      });
                      assignments.reload();
                    },
                    decision === "accept"
                      ? "Offer accepted. Open Deliveries to continue."
                      : "Offer declined.",
                  )
                }
              />
            ))}
          </View>
        </Card>
      ))}
      {shipments.data?.items.map((shipment) => (
        <Card key={shipment.id}>
          <Text style={styles.title}>{label(shipment.status)}</Text>
          <Text style={styles.muted}>
            {shipment.deliveryNumber} · {shipment.packageCount} packages
          </Text>
          <Button
            label="View delivery"
            secondary
            onPress={() => openDelivery(shipment.id)}
          />
        </Card>
      ))}
      <Pages
        page={page}
        next={results.data?.hasNext ?? false}
        change={setPage}
      />
      <Button label="Refresh" secondary onPress={results.reload} />
    </ScrollView>
  );
}

const next: Record<string, string> = {
  ASSIGNED: "Start pickup",
  EN_ROUTE_TO_PICKUP: "Arrive at pickup",
  PICKED_UP: "Start delivery",
  OUT_FOR_DELIVERY: "Arrive at customer",
  RETURN_REQUIRED: "Start store return",
};
const verification: Record<string, "PICKUP" | "DROPOFF" | "RETURN"> = {
  ARRIVED_AT_PICKUP: "PICKUP",
  ARRIVED_AT_DROPOFF: "DROPOFF",
  RETURNING_TO_STORE: "RETURN",
};
function addressText(snapshot: Record<string, unknown>) {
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
    .filter(
      (value): value is string => typeof value === "string" && value !== "",
    )
    .join(", ");
}

export function DeliveryDetails({
  id,
  orderId,
}: {
  id: string;
  orderId?: string;
}) {
  const { api, account } = useSession();
  const path = `/api/mobile/deliveries/${id}`;
  const results = useData<Shipment>(path);
  const row = results.data;
  const action = useAction();
  const [otp, setOtp] = useState("");
  const [issued, setIssued] = useState("");
  const [inspection, setInspection] = useState<
    Record<string, { damaged: string; missing: string }>
  >({});
  const [problem, setProblem] = useState("");
  const [received, setReceived] = useState(false);
  const [reason, setReason] = useState("");
  const role = account.user.role;
  const partner = role === "DELIVERY_PERSON";
  const tracking = useData<{
    latestLocation: { latitude: number; longitude: number } | null;
  }>(
    role === "SHOPKEEPER" && orderId ? `/api/orders/${orderId}/tracking` : null,
  );
  const status = row?.status ?? "";
  const advance = partner && next[status];
  const type = partner ? verification[status] : undefined;
  const cash = row?.order.checkout?.paymentMethod === "CASH_ON_DELIVERY";
  const collect = cash && type === "DROPOFF";
  const issuedType =
    role === "WHOLESALER" && status === "ARRIVED_AT_PICKUP"
      ? "PICKUP"
      : role === "WHOLESALER" && status === "RETURNING_TO_STORE"
        ? "RETURN"
        : role === "SHOPKEEPER" &&
            ["OUT_FOR_DELIVERY", "ARRIVED_AT_DROPOFF"].includes(status)
          ? "DROPOFF"
          : null;
  const geoStage = ["EN_ROUTE_TO_PICKUP", "OUT_FOR_DELIVERY"].includes(status);

  function send(operation: string, body: unknown, notice?: string) {
    void action.run(async () => {
      await api(`${path}/${operation}`, { body });
      results.reload();
    }, notice);
  }
  return (
    <ScrollView
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <Heading title="Delivery details" />
      <DataState {...results} retry={results.reload} />
      <ActionState {...action} />
      {row && (
        <>
          <Card>
            <Text style={styles.title}>{label(row.status)}</Text>
            <Text style={styles.muted}>{row.deliveryNumber}</Text>
            <Text style={styles.text}>
              {row.store.name} · {row.order.orderNumber}
            </Text>
            <Text style={styles.text}>
              {cash ? "Cash on delivery" : "Online payment"} ·{" "}
              {money(row.order.totalAmount)}
            </Text>
            {row.cashCollectionByDelivery[0] && (
              <Text style={styles.text}>
                Cash collected {money(row.cashCollectionByDelivery[0].amount)}
                {partner || role === "ADMIN"
                  ? row.cashCollectionByDelivery[0].remittedAt
                    ? " · Remitted"
                    : " · Awaiting remittance"
                  : ""}
              </Text>
            )}
            {tracking.data?.latestLocation && (
              <Text style={styles.muted}>
                Last shared location{" "}
                {tracking.data.latestLocation.latitude.toFixed(4)},{" "}
                {tracking.data.latestLocation.longitude.toFixed(4)}
              </Text>
            )}
            {partner && (
              <>
                <Text style={styles.muted}>
                  Pickup · {addressText(row.pickupAddressSnapshot)}
                </Text>
                <Text style={styles.muted}>
                  Drop-off · {addressText(row.dropoffAddressSnapshot)}
                </Text>
              </>
            )}
            {row.order.orderItemByOrder?.map((item) => (
              <Text key={item.id} style={styles.text}>
                {item.productName} · {item.quantity} packages
              </Text>
            ))}
          </Card>
          {advance && (
            <Card>
              {geoStage && (
                <>
                  <Button
                    label="Share current location"
                    secondary
                    disabled={action.busy}
                    onPress={() =>
                      void action.run(async () => {
                        await api("/api/mobile/location", {
                          body: { ...(await deviceLocation()), deliveryId: id },
                        });
                      }, "Location shared.")
                    }
                  />
                  <Field
                    label="Reason if location is unavailable"
                    value={reason}
                    onChangeText={setReason}
                  />
                </>
              )}
              <Button
                label={advance}
                disabled={action.busy}
                onPress={() =>
                  send("stage", {
                    action: "advance",
                    expected: status,
                    reason: geoStage ? reason.trim() || undefined : undefined,
                  })
                }
              />
            </Card>
          )}
          {type && (
            <Card>
              <Field
                label="Verification code"
                value={otp}
                onChangeText={setOtp}
                maxLength={6}
                keyboardType="number-pad"
              />
              {collect && (
                <Button
                  label={
                    received
                      ? "Cash receipt confirmed"
                      : `Confirm receipt of ${money(row.order.totalAmount)}`
                  }
                  onPress={() => setReceived(!received)}
                  secondary={received}
                  disabled={action.busy}
                />
              )}
              <Button
                label={
                  type === "DROPOFF"
                    ? collect
                      ? "Record cash and complete delivery"
                      : "Complete delivery"
                    : `Verify ${type.toLowerCase()}`
                }
                disabled={
                  action.busy || !/^\d{6}$/.test(otp) || (collect && !received)
                }
                onPress={() =>
                  send(
                    "verify",
                    { type, code: otp, cashConfirmed: collect && received },
                    "Delivery updated.",
                  )
                }
              />
            </Card>
          )}
          {issuedType && (
            <Card>
              {issuedType === "RETURN" &&
                row.order.orderItemByOrder?.map((item) => (
                  <View key={item.id} style={{ gap: 8 }}>
                    <Text style={styles.text}>
                      {item.productName} · {item.quantity} returned packages to
                      account for
                    </Text>
                    {(["damaged", "missing"] as const).map((key) => (
                      <Field
                        key={key}
                        label={label(key)}
                        keyboardType="number-pad"
                        value={inspection[item.id]?.[key] ?? ""}
                        onChangeText={(value) =>
                          setInspection((previous) => ({
                            ...previous,
                            [item.id]: {
                              damaged: previous[item.id]?.damaged ?? "",
                              missing: previous[item.id]?.missing ?? "",
                              [key]: value,
                            },
                          }))
                        }
                      />
                    ))}
                  </View>
                ))}
              <Button
                label={`Generate ${issuedType === "DROPOFF" ? "drop-off" : issuedType === "RETURN" ? "return" : "pickup"} code`}
                disabled={action.busy}
                onPress={() =>
                  void action.run(async () => {
                    const result = await api<{ code?: string }>(
                      `${path}/code`,
                      {
                        body: {
                          type: issuedType,
                          ...(issuedType === "RETURN"
                            ? {
                                inspection: row.order.orderItemByOrder?.map(
                                  (item) => {
                                    const damaged = Number(
                                      inspection[item.id]?.damaged ?? "",
                                    );
                                    const missing = Number(
                                      inspection[item.id]?.missing ?? "",
                                    );
                                    return {
                                      itemId: item.id,
                                      damaged,
                                      missing,
                                      sellable:
                                        item.quantity - damaged - missing,
                                    };
                                  },
                                ),
                              }
                            : {}),
                        },
                      },
                    );
                    setIssued(
                      result.code
                        ? `Development code ${result.code}`
                        : "Verification code sent to your email.",
                    );
                  })
                }
              />
              {!!issued && <Text style={styles.title}>{issued}</Text>}
            </Card>
          )}
          {partner &&
            [
              "ASSIGNED",
              "EN_ROUTE_TO_PICKUP",
              "ARRIVED_AT_PICKUP",
              "PICKED_UP",
              "OUT_FOR_DELIVERY",
              "ARRIVED_AT_DROPOFF",
            ].includes(status) && (
              <Card>
                <Field
                  label="Describe a delivery problem"
                  value={problem}
                  onChangeText={setProblem}
                  maxLength={500}
                  multiline
                />
                <Button
                  label="Report issue"
                  disabled={action.busy || problem.trim().length < 5}
                  onPress={() =>
                    send(
                      "stage",
                      {
                        action: "report",
                        issueType: "OTHER",
                        description: problem,
                      },
                      "Issue reported.",
                    )
                  }
                />
              </Card>
            )}
          {role === "ADMIN" &&
            (status === "DELIVERY_FAILED" ||
              (!row.pickedUpAt &&
                [
                  "OFFERED",
                  "ASSIGNED",
                  "EN_ROUTE_TO_PICKUP",
                  "ARRIVED_AT_PICKUP",
                ].includes(status))) && (
              <Card>
                <Field
                  label="Reason for return or reassignment"
                  value={reason}
                  onChangeText={setReason}
                  maxLength={500}
                />
                <Button
                  label={
                    row.pickedUpAt
                      ? "Request store return"
                      : "Release for reassignment"
                  }
                  disabled={action.busy || reason.trim().length < 3}
                  onPress={() =>
                    send(
                      "stage",
                      {
                        action: row.pickedUpAt ? "return" : "reassign",
                        reason,
                      },
                      "Delivery updated.",
                    )
                  }
                />
              </Card>
            )}
          {role === "ADMIN" && status === "PENDING_ASSIGNMENT" && (
            <Button
              label="Offer to eligible partner"
              disabled={action.busy}
              onPress={() => send("offer", {}, "Offer sent.")}
            />
          )}
        </>
      )}
      <Button
        label="Refresh"
        secondary
        onPress={() => {
          results.reload();
          tracking.reload();
        }}
      />
    </ScrollView>
  );
}
