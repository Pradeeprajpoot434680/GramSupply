import { useRef, useState } from "react";
import { Image, Linking, ScrollView, Text, View } from "react-native";
import { deviceLocation } from "./location";
import { randomUUID } from "expo-crypto";
import { origin, useData, useSession } from "./api";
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

export type Page<T> = { items: T[]; pagination: { totalPages: number } };
export type Listing = {
  id: string;
  sellingPrice: string;
  deliveryCost: string;
  minimumOrderQuantity: number;
  sellableStock: number;
  distanceKm?: number;
  store: { id: string; name: string };
  product: {
    name: string;
    sku: string;
    packagingType: string;
    unitQuantity: string;
    baseUnit: string;
    unitsPerPackage: number;
    images?: { imageUrl: string; altText: string | null }[];
  };
};

type Address = {
  id: string;
  label: string;
  city: string | null;
  district: string;
  addressLine1: string;
  latitude: number | null;
  longitude: number | null;
};
type Location = { address: Address | null; radius: number };
type ShopMode = "products" | "saved" | "cart" | "location";

function ProductCard({
  listing,
  saved,
  savedId,
  refreshed,
  issues = [],
}: {
  listing: Listing;
  saved: boolean;
  savedId?: string;
  refreshed?: () => void;
  issues?: string[];
}) {
  const { api, token } = useSession();
  const action = useAction();
  const image = listing.product.images?.[0];
  const imageUrl = image?.imageUrl.startsWith("/api/trade-images/")
    ? `${origin}${image.imageUrl}`
    : null;
  return (
    <Card>
      {imageUrl && (
        <Image
          source={{
            uri: imageUrl,
            headers: { Authorization: `Bearer ${token}` },
          }}
          alt={image?.altText ?? listing.product.name}
          resizeMode="cover"
          style={{ height: 140, borderRadius: 10 }}
        />
      )}
      <Text style={styles.title}>{listing.product.name}</Text>
      <Text style={styles.muted}>
        {label(listing.product.packagingType)} ·{" "}
        {listing.product.unitsPerPackage} × {listing.product.unitQuantity}{" "}
        {listing.product.baseUnit.toLowerCase()} · {listing.store.name}
      </Text>
      <Text style={styles.text}>
        {money(listing.sellingPrice)} per package ·{" "}
        {money(listing.deliveryCost)} delivery
      </Text>
      <Text style={styles.muted}>
        {listing.sellableStock} available · Minimum{" "}
        {listing.minimumOrderQuantity}
      </Text>
      {issues.map((issue) => (
        <Text key={issue} style={styles.error}>
          {issue}
        </Text>
      ))}
      <View style={styles.row}>
        <Button
          label="Add to cart"
          disabled={
            action.busy ||
            issues.length > 0 ||
            listing.sellableStock < listing.minimumOrderQuantity
          }
          onPress={() =>
            void action.run(
              () =>
                api("/api/mobile/cart", {
                  body: {
                    listingId: listing.id,
                    quantity: listing.minimumOrderQuantity,
                  },
                }),
              "Added to cart.",
            )
          }
        />
        {savedId && (
          <Button
            label="Remove saved item"
            secondary
            disabled={action.busy}
            onPress={() =>
              void action.run(async () => {
                await api("/api/mobile/wishlist", {
                  body: { listingId: savedId, operation: "remove" },
                });
                refreshed?.();
              }, "Removed from your list.")
            }
          />
        )}
        {!saved && (
          <Button
            label="Save"
            secondary
            disabled={action.busy}
            onPress={() =>
              void action.run(
                () =>
                  api("/api/mobile/wishlist", {
                    body: { listingId: listing.id, operation: "save" },
                  }),
                "Saved to your list.",
              )
            }
          />
        )}
      </View>
      <ActionState {...action} />
    </Card>
  );
}

export function Marketplace({
  saved,
  openLocation,
}: {
  saved: boolean;
  openLocation: () => void;
}) {
  const [entry, setEntry] = useState("");
  const [q, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const location = useData<Location>(
    saved ? null : "/api/marketplace/location",
  );
  const products = useData<Page<Listing>>(
    saved
      ? null
      : `/api/marketplace/search?q=${encodeURIComponent(q)}&page=${page}`,
  );
  const wishlist = useData<
    Page<{ id: string; storeProduct: Listing; issues: string[] }>
  >(saved ? `/api/wishlist?page=${page}` : null);
  const resource = saved ? wishlist : products;
  const items = saved
    ? wishlist.data?.items.map((item) => item.storeProduct)
    : products.data?.items;
  const search = () => {
    setPage(1);
    setQuery(entry.trim());
  };
  return (
    <ScrollView
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <Heading title={saved ? "Saved products" : "Wholesale market"} />
      {!saved && (
        <>
          <View style={styles.spread}>
            <Text style={[styles.muted, { flex: 1 }]}>
              {location.loading
                ? "Loading delivery area…"
                : location.data?.address
                  ? `${location.data.address.label} · ${location.data.radius} km`
                  : "Select a delivery address to see nearby stores."}
            </Text>
            <Button label="Address" onPress={openLocation} secondary />
          </View>
          <DataState
            loading={false}
            error={location.error}
            retry={location.reload}
          />
          <Field
            label="Search products"
            value={entry}
            onChangeText={setEntry}
            returnKeyType="search"
            onSubmitEditing={search}
            autoCapitalize="none"
          />
          <Button label="Search" onPress={search} secondary />
        </>
      )}
      <DataState {...resource} retry={resource.reload} />
      {items?.length === 0 && (
        <Text style={styles.muted}>
          {saved ? "No saved products yet." : "No listings found."}
        </Text>
      )}
      {saved
        ? wishlist.data?.items.map((item) => (
            <ProductCard
              key={item.id}
              listing={item.storeProduct}
              saved
              savedId={item.id}
              refreshed={wishlist.reload}
              issues={item.issues}
            />
          ))
        : items?.map((item) => (
            <ProductCard key={item.id} listing={item} saved={false} />
          ))}
      <Pages
        page={page}
        next={(resource.data?.pagination.totalPages ?? 0) > page}
        change={setPage}
      />
    </ScrollView>
  );
}

export function Addresses() {
  const { api, account } = useSession();
  const addresses = useData<Address[]>("/api/mobile/addresses");
  const location = useData<Location>("/api/marketplace/location");
  const [newAddress, setNewAddress] = useState(false);
  const [radius, setRadius] = useState("");
  const [address, setAddress] = useState({
    label: "",
    contactName: account.user.name,
    contactPhone: account.user.phone ?? "",
    addressLine1: "",
    addressLine2: "",
    village: "",
    landmark: "",
    city: "",
    district: "",
    state: "",
    postalCode: "",
    latitude: "",
    longitude: "",
  });
  const action = useAction();
  const refresh = () => {
    addresses.reload();
    location.reload();
  };
  const distance = radius.trim() ? radius.trim() : undefined;
  return (
    <ScrollView
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <Heading
        title="Delivery address"
        description={
          location.data?.address
            ? `Selected: ${location.data.address.label}`
            : "Select an address with coordinates."
        }
      />
      <DataState {...location} retry={location.reload} />
      <DataState {...addresses} retry={addresses.reload} />
      <Field
        label="Search radius in kilometres"
        placeholder={String(location.data?.radius ?? 20)}
        keyboardType="numeric"
        value={radius}
        onChangeText={setRadius}
      />
      <ActionState {...action} />
      {addresses.data?.map((item) => (
        <Card key={item.id}>
          <Text style={styles.title}>{item.label}</Text>
          <Text style={styles.muted}>
            {item.addressLine1} · {item.city ?? item.district}
          </Text>
          <Button
            label={
              location.data?.address?.id === item.id
                ? "Save search radius"
                : "Use this address"
            }
            disabled={
              action.busy || item.latitude === null || item.longitude === null
            }
            onPress={() =>
              void action.run(async () => {
                await api("/api/mobile/addresses", {
                  body: {
                    mode: "select",
                    addressId: item.id,
                    radius: distance,
                  },
                });
                refresh();
              }, "Delivery address saved.")
            }
          />
        </Card>
      ))}
      <Button
        label={newAddress ? "Cancel new address" : "Add an address"}
        secondary
        onPress={() => setNewAddress(!newAddress)}
      />
      {newAddress && (
        <Card>
          <Button
            label="Use my current location"
            secondary
            disabled={action.busy}
            onPress={() =>
              void action.run(async () => {
                const { latitude, longitude } = await deviceLocation();
                setAddress((current) => ({
                  ...current,
                  latitude: String(latitude),
                  longitude: String(longitude),
                }));
              }, "Location set.")
            }
          />
          {(
            [
              ["label", "Address label"],
              ["contactName", "Contact name"],
              ["contactPhone", "Phone number"],
              ["addressLine1", "Street address"],
              ["city", "City"],
              ["village", "Village"],
              ["district", "District"],
              ["state", "State"],
              ["postalCode", "PIN code"],
              ["latitude", "Latitude"],
              ["longitude", "Longitude"],
            ] as const
          ).map(([key, title]) => (
            <Field
              key={key}
              label={title}
              value={address[key]}
              onChangeText={(value) => setAddress({ ...address, [key]: value })}
            />
          ))}
          <Button
            label="Save and select address"
            disabled={action.busy}
            onPress={() =>
              void action.run(async () => {
                await api("/api/mobile/addresses", {
                  body: { mode: "create", address, radius: distance },
                });
                setNewAddress(false);
                refresh();
              }, "Delivery address saved.")
            }
          />
        </Card>
      )}
    </ScrollView>
  );
}

type Pricing = { products: string; shipping: string; total: string };
type CartData = {
  ready: boolean;
  pricing: Pricing;
  groups: {
    store: { id: string; name: string };
    minimumRemaining: string;
    items: {
      id: string;
      quantity: number;
      listing: Listing;
      issues: string[];
      pricing: Pricing;
    }[];
  }[];
};
type Checkout = {
  id: string;
  checkoutNumber: string;
  status: string;
  paymentByCheckout: { id: string; status: string; provider: string }[];
};

export function Cart({
  openLocation,
  openOrders,
}: {
  openLocation: () => void;
  openOrders: () => void;
}) {
  const { api, account } = useSession();
  const cart = useData<CartData>("/api/cart");
  const location = useData<Location>("/api/marketplace/location");
  const [method, select] = useState<"CASH_ON_DELIVERY" | "ONLINE">(
    account.methods.cash ? "CASH_ON_DELIVERY" : "ONLINE",
  );
  const pending = useData<Checkout | null>("/api/mobile/pending-checkout");
  const [lastCheckout, setCheckout] = useState<Checkout | null>();
  const checkout = lastCheckout === undefined ? pending.data : lastCheckout;
  const checkoutPending =
    checkout && ["PENDING_PAYMENT", "PAYMENT_FAILED"].includes(checkout.status);
  const attempt = useRef<{ match: string; id: string } | null>(null);
  const action = useAction();
  const addressId = location.data?.address?.id;
  const update = (id: string, body: unknown, remove = false) =>
    void action.run(async () => {
      await api(`/api/mobile/cart/${id}${remove ? "/remove" : ""}`, { body });
      cart.reload();
    });
  const place = () =>
    void action.run(async () => {
      const quote = await api<{ quoteHash: string; ready: boolean }>(
        "/api/checkout/quote",
        { body: { addressId } },
      );
      if (!quote.ready) {
        cart.reload();
        throw new Error("Review the updated cart before placing the order.");
      }
      const match = `${addressId}:${method}:${quote.quoteHash}`;
      if (attempt.current?.match !== match)
        attempt.current = { match, id: randomUUID() };
      const result = await api<Checkout>("/api/checkout/confirm", {
        body: {
          addressId,
          method,
          quoteHash: quote.quoteHash,
          idempotencyKey: attempt.current.id,
        },
      });
      setCheckout(result);
      cart.reload();
    });

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <Heading title="Cart" />
      <DataState {...pending} retry={pending.reload} />
      {checkout && (
        <Card>
          <Text style={styles.title}>
            {checkout.checkoutNumber} · {label(checkout.status)}
          </Text>
          {checkout.paymentByCheckout[0]?.provider === "LOCAL_SIMULATOR" &&
            checkout.paymentByCheckout[0]?.status === "PENDING" && (
              <Button
                label="Simulate successful payment"
                disabled={action.busy}
                onPress={() =>
                  void action.run(async () => {
                    await api(
                      `/api/dev/payments/${checkout.paymentByCheckout[0].id}/simulate`,
                      { body: { outcome: "success" } },
                    );
                    setCheckout(
                      await api<Checkout>(`/api/checkout/${checkout.id}`),
                    );
                    cart.reload();
                  }, "Payment recorded.")
                }
              />
            )}
          {checkoutPending &&
            checkout.status === "PAYMENT_FAILED" &&
            checkout.paymentByCheckout[0]?.provider === "LOCAL_SIMULATOR" && (
              <Button
                label="Retry payment"
                disabled={action.busy}
                onPress={() =>
                  void action.run(async () => {
                    await api(`/api/payments/${checkout.id}/retry`, {
                      body: {},
                    });
                    setCheckout(
                      await api<Checkout>(`/api/checkout/${checkout.id}`),
                    );
                  })
                }
              />
            )}
          {checkoutPending && (
            <Button
              label="Cancel checkout"
              secondary
              disabled={action.busy}
              onPress={() =>
                void action.run(async () => {
                  await api(`/api/checkout/${checkout.id}/cancel`, {
                    body: {},
                  });
                  setCheckout(null);
                  attempt.current = null;
                  cart.reload();
                }, "Checkout cancelled.")
              }
            />
          )}
          <Button label="View orders" onPress={openOrders} secondary />
        </Card>
      )}
      <DataState {...cart} retry={cart.reload} />
      <DataState {...location} retry={location.reload} />
      <ActionState {...action} />
      {cart.data?.groups.length === 0 && (
        <Text style={styles.muted}>Your cart is empty.</Text>
      )}
      {cart.data?.groups.map((group) => (
        <Card key={group.store.id}>
          <Text style={styles.title}>{group.store.name}</Text>
          {Number(group.minimumRemaining) > 0 && (
            <Text style={styles.muted}>
              Add {money(group.minimumRemaining)} to reach the store minimum.
            </Text>
          )}
          {group.items.map((item) => (
            <View key={item.id} style={{ gap: 6 }}>
              <Text style={styles.text}>
                {item.listing.product.name} · {item.quantity} packages ·{" "}
                {money(item.pricing.total)}
              </Text>
              {item.issues.map((issue) => (
                <Text style={styles.error} key={issue}>
                  {issue}
                </Text>
              ))}
              <View style={styles.row}>
                <Button
                  label="Increase"
                  disabled={
                    action.busy || item.quantity >= item.listing.sellableStock
                  }
                  onPress={() =>
                    update(item.id, { quantity: 1, mode: "increase" })
                  }
                  secondary
                />
                <Button
                  label="Decrease"
                  disabled={
                    action.busy ||
                    item.quantity <= item.listing.minimumOrderQuantity
                  }
                  onPress={() =>
                    update(item.id, { quantity: 1, mode: "decrease" })
                  }
                  secondary
                />
                <Button
                  label="Remove"
                  disabled={action.busy}
                  onPress={() => update(item.id, {}, true)}
                  secondary
                />
              </View>
            </View>
          ))}
        </Card>
      ))}
      {!!cart.data?.groups.length && (
        <Card>
          <Text style={styles.title}>
            Total {money(cart.data.pricing.total)}
          </Text>
          <Text style={styles.muted}>
            Products {money(cart.data.pricing.products)} · Delivery{" "}
            {money(cart.data.pricing.shipping)}
          </Text>
          <Text style={styles.text}>
            {location.data?.address?.label ?? "Choose a delivery address."}
          </Text>
          <Button label="Change address" secondary onPress={openLocation} />
          <View style={styles.row}>
            {account.methods.cash && (
              <Button
                label="Cash on delivery"
                secondary={method !== "CASH_ON_DELIVERY"}
                onPress={() => select("CASH_ON_DELIVERY")}
              />
            )}
            {account.methods.simulator && (
              <Button
                label="Test online payment"
                secondary={method !== "ONLINE"}
                onPress={() => select("ONLINE")}
              />
            )}
          </View>
          {(account.methods.webOnline ?? !account.methods.simulator) && (
            <Button
              label="Open website checkout"
              secondary
              onPress={() =>
                void action.run(() =>
                  Linking.openURL(origin + "/shopkeeper/checkout"),
                )
              }
            />
          )}
          <Button
            label="Place order"
            disabled={
              action.busy ||
              pending.loading ||
              !!checkoutPending ||
              !cart.data.ready ||
              !addressId ||
              (method === "ONLINE"
                ? !account.methods.simulator
                : !account.methods.cash)
            }
            onPress={place}
          />
        </Card>
      )}
    </ScrollView>
  );
}

export function Shop({
  mode,
  navigate,
  openOrders,
}: {
  mode: ShopMode;
  navigate: (mode: ShopMode) => void;
  openOrders: () => void;
}) {
  if (mode === "location") return <Addresses />;
  if (mode === "cart")
    return (
      <Cart openLocation={() => navigate("location")} openOrders={openOrders} />
    );
  return (
    <Marketplace
      key={mode}
      saved={mode === "saved"}
      openLocation={() => navigate("location")}
    />
  );
}
