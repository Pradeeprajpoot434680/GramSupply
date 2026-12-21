import assert from "node:assert/strict";
import { randomInt, randomUUID } from "node:crypto";
import { readFile } from "node:fs/promises";

const origin = process.env.MOBILE_SMOKE_ORIGIN;
const inbox = process.env.MOBILE_SMOKE_MAILPIT ?? "http://127.0.0.1:8025";
if (!origin || new URL(origin).hostname !== "127.0.0.1")
  throw new Error("Use the isolated mobile smoke runner.");
const password = (await readFile("prisma/seed.ts", "utf8")).match(
  /const demoPassword = "([^"]+)";/,
)[1];

async function request(path, { body, token, status = 200 } = {}) {
  const response = await fetch(origin + path, {
    method: body === undefined ? "GET" : "POST",
    headers: {
      ...(body !== undefined && { "Content-Type": "application/json" }),
      ...(token && { Authorization: `Bearer ${token}` }),
    },
    body: body === undefined ? undefined : JSON.stringify(body),
    signal: AbortSignal.timeout(20_000),
  });
  const payload = await response.json();
  assert.equal(
    response.status,
    status,
    `${path}: ${payload.error?.message ?? ""}`,
  );
  return payload.data;
}

async function latest(email) {
  const response = await fetch(
    inbox + "/api/v1/search?query=" + encodeURIComponent("to:" + email),
  );
  const { messages } = await response.json();
  return messages.find(
    (message) => message.Subject === "Your GramSupply sign-in code",
  );
}

async function login(email, testReplay = false) {
  const previous = await latest(email);
  const { challenge } = await request("/api/mobile/auth/start", {
    body: { email, password },
  });
  const current = await latest(email);
  assert(
    current?.ID && current.ID !== previous?.ID,
    "Expected a fresh Mailpit message.",
  );
  const message = await fetch(inbox + "/api/v1/message/" + current.ID).then(
    (response) => response.json(),
  );
  const code = message.Text.match(/code is (\d{6})/)?.[1];
  assert(code, "The sign-in code must arrive in Mailpit.");
  if (testReplay) {
    await request("/api/mobile/account", { token: challenge, status: 401 });
    await request("/api/mobile/auth/verify", {
      body: { challenge, code: code === "000000" ? "000001" : "000000" },
      status: 401,
    });
  }
  const { token } = await request("/api/mobile/auth/verify", {
    body: { challenge, code },
  });
  if (testReplay)
    await request("/api/mobile/auth/verify", {
      body: { challenge, code },
      status: 401,
    });
  return token;
}

const oversizedRecovery = await fetch(origin + "/api/mobile/auth/recover", {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ email: "x".repeat(64 * 1024) }),
});
assert.equal(oversizedRecovery.status, 413);

const buyer = await login("shopkeeper@example.test", true);
const seller = await login("wholesaler@example.test");
const partner = await login("delivery@example.test");
const admin = await login("admin@example.test");

const { user, methods } = await request("/api/mobile/account", {
  token: buyer,
});
assert.equal(user.role, "SHOPKEEPER");
assert(methods.cash);
const { address } = await request("/api/marketplace/location", {
  token: buyer,
});
assert(address?.id);
const { items } = await request(
  "/api/marketplace/search?q=DELIVERY-DEMO-CARTON",
  { token: buyer },
);
const listing = items.find((row) => row.product.sku === "DELIVERY-DEMO-CARTON");
assert(listing, "Seed the delivery demo.");
const saved = {
  token: buyer,
  body: { listingId: listing.id, operation: "save" },
};
await request("/api/mobile/wishlist", saved);
const wishlist = await request("/api/wishlist", { token: buyer });
const bookmark = wishlist.items.find(
  (item) => item.storeProduct.id === listing.id,
);
assert(bookmark);
await request("/api/mobile/wishlist", {
  token: buyer,
  body: { listingId: bookmark.id, operation: "remove" },
});
await request("/api/cart", { token: seller, status: 403 });
const cart = await request("/api/cart", { token: buyer });
for (const group of cart.groups) {
  for (const item of group.items)
    await request(`/api/mobile/cart/${item.id}/remove`, {
      token: buyer,
      body: {},
    });
}
await request("/api/mobile/cart", {
  token: buyer,
  body: { listingId: listing.id, quantity: 2 },
});
const quote = await request("/api/checkout/quote", {
  token: buyer,
  body: { addressId: address.id },
});
assert(quote.ready);
const checkout = await request("/api/checkout/confirm", {
  token: buyer,
  body: {
    addressId: address.id,
    method: "CASH_ON_DELIVERY",
    quoteHash: quote.quoteHash,
    idempotencyKey: randomUUID(),
  },
});
assert.equal(checkout.status, "CONFIRMED");
const after = await request(`/api/marketplace/products/${listing.id}`, {
  token: buyer,
});
assert.equal(after.sellableStock, listing.sellableStock - 2);
const order = checkout.orderByCheckout[0];
for (const operation of ["accept", "process", "pack", "ready-for-pickup"]) {
  await request(`/api/wholesaler/orders/${order.id}/${operation}`, {
    token: seller,
    body: {},
  });
}
const packed = await request(`/api/mobile/orders/${order.id}`, {
  token: seller,
});
const shipmentId = packed.deliveryByOrder[0].id;
const deliveryPath = `/api/mobile/deliveries/${shipmentId}`;
await request(deliveryPath, { token: partner, status: 404 });
const offered = await request(`${deliveryPath}/offer`, {
  token: admin,
  body: {},
});
const offers = await request("/api/mobile/offers", { token: partner });
assert(
  offers.items.some((item) => item.id === offered),
  "The named courier needs a fresh location in the test fixture.",
);
await request(`/api/mobile/offers/${offered}`, {
  token: partner,
  body: "accept",
});

const advance = (expected) =>
  request(`${deliveryPath}/stage`, {
    token: partner,
    body: {
      action: "advance",
      expected,
      reason: "Fictional GPS exception for local acceptance test",
    },
  });
await advance("ASSIGNED");
await advance("EN_ROUTE_TO_PICKUP");
const pickup = await request(`${deliveryPath}/code`, {
  token: seller,
  body: { type: "PICKUP" },
});
await request(`${deliveryPath}/verify`, {
  token: partner,
  body: { type: "PICKUP", code: pickup.code },
});
await advance("PICKED_UP");
await advance("OUT_FOR_DELIVERY");
const dropoff = await request(`${deliveryPath}/code`, {
  token: buyer,
  body: { type: "DROPOFF" },
});
await request(`${deliveryPath}/verify`, {
  token: partner,
  body: { type: "DROPOFF", code: dropoff.code, cashConfirmed: false },
  status: 409,
});
await request(`${deliveryPath}/verify`, {
  token: partner,
  body: { type: "DROPOFF", code: dropoff.code, cashConfirmed: true },
});
const delivery = await request(deliveryPath, { token: partner });
assert.equal(delivery.status, "DELIVERED");
assert.equal(delivery.order.paymentStatus, "CAPTURED");
assert.equal(delivery.cashCollectionByDelivery.length, 1);
const collections = await request("/api/mobile/cash", { token: admin });
const cash = collections.items.find(
  (row) => row.delivery.deliveryNumber === delivery.deliveryNumber,
);
assert(cash);
assert.equal(cash.amount, order.totalAmount);
await request(`/api/mobile/cash/${cash.id}/remit`, { token: admin, body: {} });
assert(
  (await request(deliveryPath, { token: partner })).cashCollectionByDelivery[0]
    .remittedAt,
);

const restockBeforeReturn = await request(
  `/api/marketplace/products/${listing.id}`,
  { token: buyer },
);
const reordered = await request(`/api/orders/${order.id}/reorder`, {
  token: buyer,
  body: {},
});
assert.equal(reordered.added, 1);
const returnQuote = await request("/api/checkout/quote", {
  token: buyer,
  body: { addressId: address.id },
});
const second = await request("/api/checkout/confirm", {
  token: buyer,
  body: {
    addressId: address.id,
    method: "CASH_ON_DELIVERY",
    quoteHash: returnQuote.quoteHash,
    idempotencyKey: randomUUID(),
  },
});
const returnOrder = second.orderByCheckout[0];
for (const operation of ["accept", "process", "pack", "ready-for-pickup"]) {
  await request(`/api/wholesaler/orders/${returnOrder.id}/${operation}`, {
    token: seller,
    body: {},
  });
}
const shipment = (
  await request(`/api/mobile/orders/${returnOrder.id}`, { token: seller })
).deliveryByOrder[0];
const returnPath = `/api/mobile/deliveries/${shipment.id}`;
const returnOffer = await request(`${returnPath}/offer`, {
  token: admin,
  body: {},
});
await request(`/api/mobile/offers/${returnOffer}`, {
  token: partner,
  body: "accept",
});
for (const expected of ["ASSIGNED", "EN_ROUTE_TO_PICKUP"]) {
  await request(`${returnPath}/stage`, {
    token: partner,
    body: {
      action: "advance",
      expected,
      reason: "Fictional test coordinates unavailable",
    },
  });
}
const returnPickup = await request(`${returnPath}/code`, {
  token: seller,
  body: { type: "PICKUP" },
});
await request(`${returnPath}/verify`, {
  token: partner,
  body: { type: "PICKUP", code: returnPickup.code },
});
await request(`${returnPath}/stage`, {
  token: partner,
  body: {
    action: "report",
    issueType: "DAMAGED_PACKAGE",
    description: "Fictional package damage",
  },
});
await request(`${returnPath}/stage`, {
  token: admin,
  body: { action: "return", reason: "Inspect packages at the store" },
});
await request(`${returnPath}/stage`, {
  token: partner,
  body: { action: "advance", expected: "RETURN_REQUIRED" },
});
const returning = await request(returnPath, { token: seller });
const item = returning.order.orderItemByOrder[0];
const returnedCode = await request(`${returnPath}/code`, {
  token: seller,
  body: {
    type: "RETURN",
    inspection: [{ itemId: item.id, sellable: 1, damaged: 1, missing: 0 }],
  },
});
await request(`${returnPath}/verify`, {
  token: partner,
  body: { type: "RETURN", code: returnedCode.code },
});
assert.equal(
  (await request(returnPath, { token: seller })).status,
  "RETURNED_TO_STORE",
);
assert.equal(
  (await request(`/api/marketplace/products/${listing.id}`, { token: buyer }))
    .sellableStock,
  restockBeforeReturn.sellableStock - 1,
);

const ownStores = await request("/api/trade/stores/mine?pageSize=100", {
  token: seller,
});
const store = ownStores.items.find((item) => item.id === listing.store.id);
assert(store);
const inventory = await request(
  `/api/trade/stores/${store.id}/inventory?pageSize=100`,
  { token: seller },
);
const existingProducts = new Set(
  inventory.items.map((item) => item.product.id),
);
const catalog = await request("/api/trade/catalog/products?pageSize=100", {
  token: seller,
});
const extra = catalog.items.find(
  (item) => !existingProducts.has(item.id) && Number(item.mrp ?? 10) >= 1,
);
assert(extra, "The fixture needs at least one available catalog package.");
const listingInput = {
  productId: extra.id,
  sellingPrice: "1.00",
  initialStock: 4,
  minimumOrderQuantity: 1,
  lowStockThreshold: 2,
};
await request(`/api/mobile/inventory/${store.id}/listings`, {
  token: buyer,
  body: listingInput,
  status: 403,
});
const createdListing = await request(
  `/api/mobile/inventory/${store.id}/listings`,
  { token: seller, body: listingInput },
);
await request(
  `/api/mobile/inventory/${store.id}/restock/${createdListing.id}`,
  { token: seller, body: { quantity: 3, reason: "Fictional stock receipt" } },
);
const replenished = await request(
  `/api/trade/stores/${store.id}/products/${createdListing.id}`,
  { token: seller },
);
assert.equal(replenished.availableStock, 7);

const ticket = await request("/api/mobile/support", {
  token: buyer,
  body: {
    category: "ORDER",
    subject: "Fictional mobile support",
    description: "The local order was delivered.",
    orderId: order.id,
  },
});
const support = `/api/mobile/support/${ticket.id}`;
await request(support, { token: seller, status: 404 });
await request(`${support}/reply`, {
  token: admin,
  body: { message: "Internal fixture note", internal: true },
});
await request(`${support}/reply`, {
  token: admin,
  body: { message: "Public fixture reply", internal: false },
});
assert.deepEqual(
  (await request(support, { token: buyer })).messages.map((row) => row.message),
  ["Public fixture reply"],
);
await request(`${support}/manage`, {
  token: admin,
  body: {
    status: "RESOLVED",
    priority: ticket.priority,
    assignedAdminId: null,
    reason: "Fictional issue resolved",
  },
});
assert.equal((await request(support, { token: buyer })).status, "RESOLVED");

const email = `mobile-${randomUUID()}@example.test`;
await request("/api/mobile/auth/register", {
  body: {
    email,
    password,
    confirmPassword: password,
    name: "Fictional mobile registration",
    phone: String(randomInt(9_000_000_000, 9_999_999_999)),
    role: "SHOPKEEPER",
    terms: true,
  },
});
const registered = await login(email);
assert.equal(
  (await request("/api/mobile/account", { token: registered })).user.email,
  email,
);

for (const token of [buyer, seller, partner, admin, registered]) {
  await request("/api/mobile/auth/logout", { token, body: {} });
  await request("/api/mobile/account", { token, status: 401 });
}
console.log(
  "Passed mobile MFA, registration, role access, wishlist, cart, COD checkout, stock reservation, courier OTPs, cash remittance, inspected return, listing and restocking, support privacy and logout.",
);
