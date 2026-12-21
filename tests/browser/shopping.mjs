import assert from "node:assert/strict";
const root = process.env.BROWSER_TEST_ORIGIN;
const debuggerRoot = process.env.CHROME_DEBUG_ORIGIN;
if (!root || !debuggerRoot) throw new Error("Use pnpm test:browser.");
const targets = await (await fetch(debuggerRoot + "/json/list")).json();
const ws = new WebSocket(
  targets.find((target) => target.type === "page").webSocketDebuggerUrl,
);
await new Promise((resolve, reject) => {
  ws.onopen = resolve;
  ws.onerror = reject;
});
let nextId = 0;
const pending = new Map();
let acceptDialog = false;
ws.onmessage = (event) => {
  const message = JSON.parse(event.data);
  if (message.method === "Page.javascriptDialogOpening")
    void send("Page.handleJavaScriptDialog", { accept: acceptDialog });
  if (message.method === "Runtime.exceptionThrown")
    console.error(
      message.params.exceptionDetails.exception?.description ??
        message.params.exceptionDetails.text,
    );
  if (!message.id) return;
  const call = pending.get(message.id);
  if (!call) return;
  pending.delete(message.id);
  if (message.error) call.reject(new Error(message.error.message));
  else call.resolve(message.result);
};
function send(method, params = {}) {
  const id = ++nextId;
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject });
    ws.send(JSON.stringify({ id, method, params }));
  });
}
async function evaluate(expression) {
  const data = await send("Runtime.evaluate", {
    expression,
    awaitPromise: true,
    returnByValue: true,
  });
  if (data.exceptionDetails)
    throw new Error(
      data.exceptionDetails.exception?.description ??
        data.exceptionDetails.text,
    );
  return data.result.value;
}
async function until(expression) {
  for (let tries = 0; tries < 80; tries++) {
    try {
      if (await evaluate(expression)) return;
    } catch {}
    await new Promise((resolve) => setTimeout(resolve, 125));
  }
  throw new Error(
    `Timed out: ${expression}; state: ${await evaluate('location.pathname+" "+document.body.innerText.slice(0,900)')}`,
  );
}
async function visit(path, heading) {
  await send("Page.navigate", { url: root + path });
  await until(
    `document.readyState === "complete" && document.querySelector("h1")?.textContent.includes(${JSON.stringify(heading)})`,
  );
  await new Promise((resolve) => setTimeout(resolve, 220));
}
async function viewport(width) {
  await send("Emulation.setDeviceMetricsOverride", {
    width,
    height: 950,
    deviceScaleFactor: 1,
    mobile: width < 700,
  });
}
async function click(text, selector = "button") {
  await evaluate(
    `[...document.querySelectorAll(${JSON.stringify(selector)})].find(e => e.textContent.trim() === ${JSON.stringify(text)} && e.getClientRects().length)?.click()`,
  );
}
async function fill(values) {
  await evaluate(`for (const [name, value] of Object.entries(${JSON.stringify(values)})) {
    const input = Array.from(document.querySelectorAll("input,select,textarea")).find(field=>field.name===name);
    if (!input) throw new Error("Missing input: " + name);
    const key = input.tagName === "SELECT" ? HTMLSelectElement : input.tagName === "TEXTAREA" ? HTMLTextAreaElement : HTMLInputElement;
    Object.getOwnPropertyDescriptor(key.prototype, "value").set.call(input, value);
    input.dispatchEvent(new Event("input", { bubbles: true }));
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }`);
}
async function latestLoginMail(email) {
  const inbox = process.env.BROWSER_TEST_MAILPIT_URL ?? "http://127.0.0.1:8025";
  const response = await fetch(
    `${inbox}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`,
  );
  if (!response.ok) throw new Error("Cannot query the Mailpit inbox.");
  const { messages } = await response.json();
  const message = messages.find(
    ({ Subject }) => Subject === "Your GramSupply sign-in code",
  );
  if (!message) return null;
  const detail = await fetch(`${inbox}/api/v1/message/${message.ID}`);
  if (!detail.ok) throw new Error("Cannot read the Mailpit message.");
  return {
    id: message.ID,
    code: (await detail.json()).Text.match(/code is ([0-9]{6})/)?.[1],
  };
}
async function login(email, password, path) {
  await visit("/login", "Log in");
  const previous = await latestLoginMail(email);
  await fill({ email, password });
  await click("Log in");
  await until('!!document.querySelector("input[name=otp]")');
  assert.equal(
    await evaluate(
      'fetch("/api/auth/session").then(r => r.json()).then(s => Boolean(s?.user))',
    ),
    false,
    "A password alone should leave the browser without a session.",
  );
  const message = await latestLoginMail(email);
  assert(
    message?.code && message.id !== previous?.id,
    "A new sign-in code should reach Mailpit.",
  );
  await fill({ otp: message.code });
  await click("Verify code");
  await until(
    `["/account",${JSON.stringify(path)}].includes(location.pathname)`,
  );
  if (await evaluate('location.pathname==="/account"'))
    await send("Page.navigate", { url: root + path });
  await until(
    `location.pathname === ${JSON.stringify(path)} && !!document.querySelector("h1")`,
  );
}
async function api(url) {
  return evaluate(
    `(async()=>{const response=await fetch(${JSON.stringify(url)});return {status:response.status,data:(await response.json()).data}})()`,
  );
}
const has = (value) =>
  until(`document.body.innerText.includes(${JSON.stringify(value)})`);
const password = "GramSupply-Local-2026!";
const cents = (value) => Math.round(Number(value) * 100);
async function clearShopping() {
  await visit("/shopkeeper/cart", "Shopping cart");
  const before = await api("/api/cart");
  if (before.data.count) {
    await click("Clear cart");
    await has("Your cart is empty.");
  }
  await visit("/shopkeeper/wishlist", "Wishlist");
  const saved = await api("/api/wishlist");
  for (let index = 0; index < saved.data.items.length; index++) {
    await click("Remove");
    await until(
      `document.querySelectorAll(".market-product-card").length<${saved.data.items.length - index}`,
    );
  }
}
async function journey(width) {
  await viewport(width);
  await login("shopkeeper@example.test", password, "/shopkeeper");
  if (width === 360)
    assert.equal(await evaluate("document.documentElement.scrollWidth"), 360);
  await clearShopping();
  await visit("/shopkeeper", "Restock your shop");
  await click("Change location");
  await until('!!document.querySelector("dialog[open]")');
  await click("Edit address pin");
  await until('!!document.querySelector(".leaflet-marker-draggable")');
  await send("Browser.setPermission", {
    permission: { name: "geolocation" },
    setting: "granted",
    origin: root,
  });
  await send("Emulation.setGeolocationOverride", {
    latitude: 26.4499,
    longitude: 74.6399,
    accuracy: 15,
  });
  await click("Use current location");
  await has("Location found.");
  await click("20 km");
  await click("Apply location and radius");
  await until('!document.querySelector("dialog[open]")');
  const current = await api("/api/marketplace/location");
  assert.equal(current.data.point.radius, 20);
  assert.equal(current.data.point.latitude, 26.4499);
  await visit("/shopkeeper/stores", "Nearby wholesale stores");
  if (width === 360)
    assert.equal(await evaluate("document.documentElement.scrollWidth"), 360);
  await click("Map view", "a");
  await until('!!document.querySelector(".market-map.leaflet-container")');
  const nearby = await api("/api/marketplace/stores");
  assert.ok(nearby.data.items.length >= 2);
  const firstStore = nearby.data.items.find(
    (store) => store.name === "Pushkar Dry Goods Hub",
  );
  const secondStore = nearby.data.items.find(
    (store) => store.name === "Fictional Rampura Trading",
  );
  assert.ok(firstStore && secondStore);
  await visit("/shopkeeper/stores/" + firstStore.slug, firstStore.name);
  await evaluate(
    'document.querySelector(".market-filters input[name=q]").value="Parle-G"',
  );
  await click("Apply filters");
  await until('new URLSearchParams(location.search).get("q")==="Parle-G"');
  const first = (
    await api(
      "/api/marketplace/stores/" +
        firstStore.slug +
        "/products?q=PARLEG-100G-C120",
    )
  ).data.items.find((item) => item.product.sku === "PARLEG-100G-C120");
  assert.ok(first);
  await visit("/shopkeeper/products/" + first.id, first.product.name);
  await has("Other nearby sellers");
  await until(
    'document.querySelector(".market-gallery img")?.complete && document.querySelector(".market-gallery img").naturalWidth > 0',
  );
  await click("Add to cart");
  await has("Added to cart.");
  await visit("/shopkeeper/cart", "Shopping cart");
  await evaluate(
    `document.querySelector('.market-cart-item button[aria-label="Increase quantity"]').click()`,
  );
  await until(
    `Number(document.querySelector('.market-cart-item input[type="number"]').value)===${first.minimumOrderQuantity + 1}`,
  );
  await click("Update quantity");
  await until(
    `(async()=>{const body=await (await fetch('/api/cart')).json();return body.data.count===${first.minimumOrderQuantity + 1};})()`,
  );
  const search = await api("/api/marketplace/search?q=coffee");
  assert.ok(search.data.items.length);
  await visit("/shopkeeper/search?q=coffee", "Search results");
  const second = (
    await api(
      "/api/marketplace/stores/" + secondStore.slug + "/products?q=COFFEE",
    )
  ).data.items.find((item) => item.product.sku === "COFFEE");
  assert.ok(second);
  await visit("/shopkeeper/products/" + second.id, second.product.name);
  await click("Add to cart");
  await has("Added to cart.");
  await visit("/shopkeeper/cart", "Shopping cart");
  const cart = await api("/api/cart");
  assert.equal(cart.data.groups.length, 2);
  assert.equal(
    cart.data.count,
    first.minimumOrderQuantity + 1 + second.minimumOrderQuantity,
  );
  assert.equal(
    cents(cart.data.pricing.total),
    (first.minimumOrderQuantity + 1) *
      (cents(first.sellingPrice) + cents(first.deliveryCost)) +
      second.minimumOrderQuantity *
        (cents(second.sellingPrice) + cents(second.deliveryCost)),
  );
  if (width === 360)
    assert.equal(await evaluate("document.documentElement.scrollWidth"), 360);
  await click("Move to wishlist");
  await until('document.querySelectorAll(".market-cart-group").length===1');
  await visit("/shopkeeper/wishlist", "Wishlist");
  await has(first.product.name);
  await evaluate(
    `document.querySelector('${width === 360 ? ".market-mobile-account" : ".market-desktop-account"}').open=true`,
  );
  await click("Log out");
  await until('location.pathname==="/login"');
  assert.equal((await api("/api/cart")).status, 401);
  await login("shopkeeper@example.test", password, "/shopkeeper");
  assert.equal(
    (await api("/api/cart")).data.count,
    second.minimumOrderQuantity,
  );
  assert.equal((await api("/api/wishlist")).data.items.length, 1);
  console.log(
    `Passed ${width}px shopping journey, location, map, search, quantities, grouped totals, wishlist and session persistence.`,
  );
  await evaluate(
    `document.querySelector('${width === 360 ? ".market-mobile-account" : ".market-desktop-account"}').open=true`,
  );
  await click("Log out");
  await until('location.pathname==="/login"');
}
async function checkoutJourney() {
  const logout = async (width) => {
    if (width)
      await evaluate(
        `document.querySelector('${width === 360 ? ".market-mobile-account" : ".market-desktop-account"}').open=true`,
      );
    else
      await evaluate(
        'for(const menu of document.querySelectorAll("details")) menu.open=true',
      );
    await click("Log out");
    await until('location.pathname==="/login"');
  };
  await viewport(360);
  await login("shopkeeper@example.test", password, "/shopkeeper");
  await clearShopping();
  const active = (
    await evaluate(`(async()=>{
    const reply=await (await fetch("/api/marketplace/stores")).json();
    return reply.data.items;
  })()`)
  ).filter((store) =>
    ["Fictional Rampura Trading", "Pushkar Dry Goods Hub"].includes(store.name),
  );
  assert.equal(active.length, 2);
  for (const store of active) {
    const result = await api(
      "/api/marketplace/stores/" + store.slug + "/products?q=PARLEG",
    );
    const biscuit = result.data.items.find(
      (item) => item.product.sku === "PARLEG-100G-C120",
    );
    assert.ok(biscuit);
    await visit("/shopkeeper/products/" + biscuit.id, biscuit.product.name);
    await click("Add to cart");
    await has("Added to cart.");
  }
  await visit("/shopkeeper/cart", "Shopping cart");
  await click("Checkout", "a");
  await has("Review store orders");
  await click("Use address");
  await until('new URLSearchParams(location.search).has("address")');
  await has("Total payable");
  assert.equal(await evaluate("document.documentElement.scrollWidth"), 360);
  await click("Place order");
  await until('location.pathname.startsWith("/shopkeeper/checkout/")');
  const checkoutId = await evaluate('location.pathname.split("/").pop()');
  await has("Simulate failed payment");
  await click("Simulate failed payment");
  await has("Retry payment");
  assert.equal((await api("/api/cart")).data.groups.length, 2);
  await click("Retry payment");
  await has("Simulate successful payment");
  await click("Simulate successful payment");
  await has("Order confirmation");
  const checkout = (await api("/api/checkout/" + checkoutId)).data;
  assert.equal(checkout.status, "CONFIRMED");
  assert.equal(checkout.orderByCheckout.length, 2);
  assert.equal((await api("/api/cart")).data.count, 0);
  const [cancelled, fulfill] = checkout.orderByCheckout;
  await visit("/shopkeeper/orders", "Your orders");
  for (const order of checkout.orderByCheckout) await has(order.orderNumber);
  await visit(
    "/shopkeeper/orders/" + cancelled.id,
    cancelled.sellerSnapshot.name,
  );
  await api("/api/orders/" + cancelled.id);
  await click("Cancel order", "summary");
  await fill({ reason: "Browser checkout fixture cancellation" });
  await click("Confirm cancellation");
  await has("Refund ₹");
  const cancelledOrder = (await api("/api/orders/" + cancelled.id)).data;
  assert.equal(cancelledOrder.status, "CANCELLED");
  assert.ok(
    cancelledOrder.inventoryReservationByOrder.every(
      (row) => row.status === "RELEASED",
    ),
  );
  const remaining = (await api("/api/orders/" + fulfill.id)).data;
  assert.equal(remaining.status, "PLACED");
  assert.ok(
    remaining.inventoryReservationByOrder.every(
      (row) => row.status === "CONFIRMED",
    ),
  );
  const refundId = cancelledOrder.refundByOrder[0].id;
  const simulated = await evaluate(
    `(async()=>{const res=await fetch("/api/dev/refunds/${refundId}/simulate",{method:"POST",headers:{"Content-Type":"application/json"},body:'{"outcome":"success"}'});return res.status})()`,
  );
  assert.equal(simulated, 200);
  await click("Reorder");
  await has("1 product lines added");
  const reordered = (await api("/api/cart")).data;
  assert.equal(reordered.count, 2);
  const line = reordered.groups[0].items[0];
  assert.equal(
    cents(line.pricing.total),
    line.quantity *
      (cents(line.listing.sellingPrice) + cents(line.listing.deliveryCost)),
  );
  const receiptStatus = await evaluate(
    `fetch("/api/orders/${cancelled.id}/receipt").then(async response=>[response.status,(await response.text()).includes("development receipt")])`,
  );
  assert.deepEqual(receiptStatus, [200, true]);
  await logout(360);
  await viewport(1280);
  await login("wholesaler@example.test", password, "/wholesaler");
  await visit(
    "/wholesaler/stores/" + fulfill.storeId + "/orders",
    fulfill.sellerSnapshot.name,
  );
  await has(fulfill.orderNumber);
  await has("Confirmed product sales");
  await visit("/wholesaler/orders/" + fulfill.id, fulfill.sellerSnapshot.name);
  for (const [button, label] of [
    ["ACCEPTED", "Accepted"],
    ["PROCESSING", "Processing"],
    ["PACKED", "Packed"],
    ["READY FOR PICKUP", "Ready for pickup"],
  ]) {
    await click(button);
    await has(label + " · Payment");
  }
  const sellerOrder = (await api("/api/wholesaler/orders/" + fulfill.id)).data;
  assert.equal(sellerOrder.status, "READY_FOR_PICKUP");
  await logout();
  await login("shopkeeper@example.test", password, "/shopkeeper");
  await visit("/shopkeeper/orders/" + fulfill.id, fulfill.sellerSnapshot.name);
  await has("Ready for pickup · Payment");
  await api("/api/orders/" + fulfill.id);
  await click("Request cancellation review", "summary");
  await fill({ reason: "Browser cancellation review fixture" });
  await click("Request cancellation review");
  await has("Cancellation review Pending");
  await logout(1280);
  await login("admin@example.test", password, "/admin");
  await visit("/admin/orders?cancellation=pending", "Orders");
  await has(fulfill.orderNumber);
  await visit("/admin/orders/" + fulfill.id, fulfill.sellerSnapshot.name);
  await api("/api/orders/" + fulfill.id);
  await click("Decline cancellation request", "summary");
  await fill({ reason: "Fixture order remains ready" });
  await click("Decline cancellation request");
  await has("Cancellation review Declined");
  await visit("/admin/refunds", "Refunds");
  await has("Processed");
  await visit("/admin/payments", "Payments");
  await has("Recent payment events");
  console.log(
    "Passed mobile checkout, failed payment and retry, multi-store capture, partial cancellation/refund, receipt and reorder, desktop seller fulfillment, and admin monitoring.",
  );
}

async function deliveryJourney() {
  const logout = async () => {
    await evaluate(
      'for(const menu of document.querySelectorAll("details")) menu.open=true',
    );
    await click("Log out");
    await until('location.pathname==="/login"');
  };
  const press = async (text) => {
    await click(text);
  };
  const readCode = async () => {
    await has("Development code");
    return evaluate(
      "document.body.innerText.match(/Development code (\\d{6})/)[1]",
    );
  };
  await viewport(360);
  await login("shopkeeper@example.test", password, "/shopkeeper");
  await clearShopping();
  const resp = await api("/api/marketplace/search?q=DELIVERY-DEMO-CARTON");
  const item = resp.data.items.find(
    (row) => row.product.sku === "DELIVERY-DEMO-CARTON",
  );
  assert.ok(item);
  await visit("/shopkeeper/products/" + item.id, item.product.name);
  await evaluate(
    `document.querySelector('button[aria-label="Increase quantity"]').click()`,
  );
  await press("Add to cart");
  await has("Added to cart.");
  await visit("/shopkeeper/checkout", "Checkout");
  await press("Place order");
  await until('location.pathname.startsWith("/shopkeeper/checkout/")');
  const checkoutId = await evaluate('location.pathname.split("/").pop()');
  await has("Simulate successful payment");
  await press("Simulate successful payment");
  await has("Order confirmation");
  const placed = (await api("/api/checkout/" + checkoutId)).data;
  const order = placed.orderByCheckout[0];
  await logout();

  await viewport(1280);
  await login("wholesaler@example.test", password, "/wholesaler");
  await visit("/wholesaler/orders/" + order.id, order.sellerSnapshot.name);
  for (const [button, state] of [
    ["ACCEPTED", "Accepted"],
    ["PROCESSING", "Processing"],
    ["PACKED", "Packed"],
    ["READY FOR PICKUP", "Ready for pickup"],
  ]) {
    await press(button);
    await has(state + " · Payment");
  }
  const orderDelivery = (await api("/api/wholesaler/orders/" + order.id)).data
    .deliveryByOrder[0];
  await logout();

  await login("admin@example.test", password, "/admin");
  await visit("/admin/deliveries/" + orderDelivery.id, "Delivery details");
  await has("Estimated contribution");
  const courierId = await evaluate(
    '[...document.querySelectorAll("select[name=partnerId] option")].find(option=>option.textContent.includes("Meera Shinde")).value',
  );
  await fill({ partnerId: courierId });
  await press("Offer to partner");
  await has("Offered");
  await logout();

  await viewport(360);
  await login("delivery@example.test", password, "/delivery");
  await visit("/delivery/offers", "Delivery offers");
  const option = await evaluate(
    '!![...document.querySelectorAll("button")].find(e=>e.textContent==="Accept offer")',
  );
  assert.ok(option);
  await press("Accept offer");
  await has("No current offers.");
  await visit("/delivery/" + orderDelivery.id, "Delivery details");
  await press("Start pickup");
  await has("Arrive at pickup");
  await fill({ reason: "Local geolocation exception" });
  await press("Arrive at pickup");
  await has("Verify pickup");
  await logout();

  await viewport(1280);
  await login("wholesaler@example.test", password, "/wholesaler");
  await visit(
    "/wholesaler/orders/" + order.id + "/delivery",
    "Delivery details",
  );
  await press("Generate pickup code");
  const pickup = await readCode();
  await logout();

  await viewport(360);
  await login("delivery@example.test", password, "/delivery");
  await visit("/delivery/" + orderDelivery.id, "Delivery details");
  await fill({ code: pickup });
  await press("Verify pickup");
  await has("Start delivery");
  await press("Start delivery");
  await has("Arrive at customer");
  await fill({ latitude: "26.45", longitude: "74.65" });
  await press("Share location");
  await has("Last shared location");
  await fill({ reason: "Local geolocation exception" });
  await press("Arrive at customer");
  await has("Complete delivery");
  await logout();

  await login("shopkeeper@example.test", password, "/shopkeeper");
  await visit("/shopkeeper/orders/" + order.id + "/tracking", "Track order");
  await has("Last shared location");
  assert.equal(await evaluate("document.documentElement.scrollWidth"), 360);
  await press("Generate delivery code");
  const dropoff = await readCode();
  await logout();

  await login("delivery@example.test", password, "/delivery");
  await visit("/delivery/" + orderDelivery.id, "Delivery details");
  await fill({ code: dropoff });
  await press("Complete delivery");
  await has("Delivered");
  await visit("/delivery/earnings", "Delivery earnings");
  await has("Completed deliveries");
  await logout();

  await viewport(1280);
  await login("admin@example.test", password, "/admin");
  await visit("/admin/finance/settlements", "Platform finance");
  const heading =
    'document.querySelector("article")?.querySelector("p")?.textContent';
  const previous = await evaluate(heading);
  await fill({ recipientId: courierId });
  await press("Create batch");
  await until(
    `(${heading})?.includes("Meera Shinde") && (${heading})!==${JSON.stringify(previous ?? "")}`,
  );
  const batch = await evaluate(heading);
  const batchState = (state) =>
    until(
      `(${heading})===${JSON.stringify(batch)} && document.querySelector("article")?.querySelectorAll("p")[1]?.textContent.includes(" · ${state} · ")`,
    );
  await batchState("Pending");
  await fill({ result: "failure" });
  await click("Apply simulated outcome", "article:first-of-type button");
  await batchState("Failed");
  await fill({ result: "success" });
  await click("Apply simulated outcome", "article:first-of-type button");
  await batchState("Completed");
  await visit("/admin/finance/reconciliation", "Platform finance");
  await has("0 ledger discrepancies found.");
  await visit("/admin/finance/products", "Platform finance");
  await has("Demonstration delivery carton");
  console.log(
    "Passed mobile purchase, delivery offers, handover and delivery OTPs, scoped GPS, earnings, desktop settlement failure and retry, and ledger reconciliation.",
  );
}

async function deliveryExceptionsJourney() {
  const fixtures = JSON.parse(process.env.BROWSER_DELIVERY_FIXTURES);
  const logout = async () => {
    await evaluate(
      'for(const menu of document.querySelectorAll("details")) menu.open=true',
    );
    await click("Log out");
    await until('location.pathname==="/login"');
  };
  await viewport(1280);
  await login("admin@example.test", password, "/admin");
  await visit("/admin/deliveries/" + fixtures.unassigned, "Delivery details");
  await has(
    "No eligible partner with recent location and sufficient capacity.",
  );
  await visit("/admin/deliveries/unassigned", "Unassigned deliveries");
  await click("Run dispatch");
  await has("expired offers checked.");
  await visit("/admin/deliveries/" + fixtures.offered, "Delivery details");
  await has("· Expired ·");
  await has("Pending assignment");
  await visit("/admin/deliveries/" + fixtures.failed, "Delivery details");
  await fill({ reason: "Inspect all packages at the original store" });
  await click("Request store return");
  await has("Return required");
  await logout();

  await viewport(360);
  await login("delivery-partner-failed@example.test", password, "/delivery");
  await visit("/delivery/" + fixtures.failed, "Delivery details");
  await click("Start store return");
  await has("Verify return");
  await logout();

  await viewport(1280);
  await login("wholesaler@example.test", password, "/wholesaler");
  await visit("/wholesaler/deliveries/" + fixtures.failed, "Delivery details");
  const field = await evaluate(
    'document.querySelector("input[name^=sellable]").name',
  );
  await fill({ [field]: "1", [field.replace("sellable", "damaged")]: "1" });
  await click("Complete inspection and generate return code");
  await has("Development code");
  const code = await evaluate(
    "document.body.innerText.match(/Development code (\\d{6})/)[1]",
  );
  await logout();

  await viewport(360);
  await login("delivery-partner-failed@example.test", password, "/delivery");
  await visit("/delivery/" + fixtures.failed, "Delivery details");
  await fill({ code });
  await click("Verify return");
  await has("Returned to store");
  console.log(
    "Passed no eligible courier, persisted offer expiry, failed shipment routing, seller inspection and verified return.",
  );
}

async function supportJourney() {
  const logout = async () => {
    await evaluate(
      'for(const menu of document.querySelectorAll("details")) menu.open=true',
    );
    await click("Log out");
    await until('location.pathname==="/login"');
  };
  await visit("/", "Wholesale shopping");
  assert.deepEqual(
    await evaluate(
      `fetch(${JSON.stringify(root + "/api/health")}).then(r=>r.json())`,
    ),
    { status: "UP" },
  );
  assert.deepEqual(
    await evaluate(
      `fetch(${JSON.stringify(root + "/api/health/ready")}).then(r=>r.json())`,
    ),
    { status: "READY" },
  );
  const subject =
    "Fictional support request " + crypto.randomUUID().slice(0, 8);
  await viewport(360);
  await login("shopkeeper@example.test", password, "/shopkeeper");
  await visit("/shopkeeper/support", "How can we help?");
  assert.equal(await evaluate("document.documentElement.scrollWidth"), 360);
  await fill({
    category: "ORDER",
    subject,
    description: "A fictional order was missing a package on delivery.",
  });
  await click("Create ticket");
  await until('location.pathname.startsWith("/shopkeeper/support/")');
  await has(subject);
  const ticketId = await evaluate('location.pathname.split("/").at(-1)');
  await logout();

  await viewport(1280);
  await login("admin@example.test", password, "/admin");
  await visit("/admin/support/" + ticketId, subject);
  await fill({
    status: "WAITING_FOR_USER",
    priority: "HIGH",
    reason: "Checking the fictional delivery record.",
  });
  await click("Save ticket");
  await has("Waiting for user");
  await fill({ message: "This is a private admin note" });
  await evaluate('document.querySelector("input[name=internal]").click()');
  await click("Send reply");
  await has("This is a private admin note");
  await fill({ message: "What did the package label say?" });
  await click("Send reply");
  await has("What did the package label say?");
  await visit("/admin/system-health", "System health");
  await has("Migrations verified");
  await visit("/admin/system-health/jobs", "Scheduled job history");
  await visit("/admin/operations/dead-letter", "Dead letters");
  await logout();

  await viewport(360);
  await login("shopkeeper@example.test", password, "/shopkeeper");
  await visit("/shopkeeper/support/" + ticketId, subject);
  await has("What did the package label say?");
  assert.equal(
    await evaluate(
      'document.body.innerText.includes("This is a private admin note")',
    ),
    false,
  );
  await fill({ message: "The label said Demo Carton." });
  await click("Send reply");
  await has("The label said Demo Carton.");
  await has("In progress");
  console.log(
    "Passed health, readiness, mobile ticket creation, admin status and replies, private note visibility, and customer follow-up.",
  );
}

try {
  await send("Page.enable");
  await send("Runtime.enable");
  acceptDialog = true;
  if (process.env.BROWSER_TEST_PHASE === "6") await supportJourney();
  else if (process.env.BROWSER_DELIVERY_FIXTURES)
    await deliveryExceptionsJourney();
  else if (process.env.BROWSER_TEST_PHASE === "5") await deliveryJourney();
  else if (process.env.BROWSER_TEST_PHASE === "4") await checkoutJourney();
  else {
    await journey(1280);
    await journey(360);
    const disabled = await evaluate(
      `fetch("/api/dev/payments/2b153eb4-050c-4484-bf04-3c20368ec5ba/simulate",{method:"POST"}).then(response=>response.status)`,
    );
    assert.equal(disabled, 404);
    for (const path of [
      "/api/dev/delivery/2b153eb4-050c-4484-bf04-3c20368ec5ba/simulate-location",
      "/api/dev/settlements/2b153eb4-050c-4484-bf04-3c20368ec5ba/simulate",
    ]) {
      assert.equal(
        await evaluate(
          `fetch(${JSON.stringify(path)},{method:"POST"}).then(response=>response.status)`,
        ),
        404,
      );
    }
    console.log("Passed production payment simulator route restriction.");
  }
} finally {
  ws.close();
}
