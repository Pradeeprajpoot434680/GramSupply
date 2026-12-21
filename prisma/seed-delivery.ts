import { randomUUID } from "node:crypto";
import { db } from "../src/lib/db";
import { saveAddress } from "../src/modules/addresses/service";
import { saveCategory, saveProduct } from "../src/modules/catalog/service";
import { saveMarketplaceLocation } from "../src/modules/marketplace/location";
import { createListing } from "../src/modules/store-products/service";
import { updateProductDeliveryCost } from "../src/modules/delivery-pricing/service";
import { addToCart } from "../src/modules/cart/service";
import {
  confirmCheckout,
  quoteCheckout,
  getCheckout,
} from "../src/modules/checkout/service";
import { simulatePayment } from "../src/modules/payments/service";
import { updateOrder } from "../src/modules/orders/service";
import {
  configureCapacity,
  offerDelivery,
  respondToOffer,
  savePayoutPolicy,
} from "../src/modules/deliveries/dispatch";
import {
  issueCode,
  operateDelivery,
  verifyCode,
} from "../src/modules/deliveries/lifecycle";
import {
  createSettlement,
  simulateSettlement,
} from "../src/modules/finance/settlements";

const scenarios = [
  "unassigned",
  "offered",
  "assigned",
  "pickup",
  "enroute",
  "completed",
  "loss",
  "failed",
  "returned",
] as const;
const point = { latitude: 26.4499, longitude: 74.6399 };
const geometry = {
  label: "Delivery demonstration",
  contactName: "Fictional buyer",
  contactPhone: "9876501001",
  addressLine1: "14 Demo Lane",
  addressLine2: "",
  village: "",
  landmark: "",
  city: "Ajmer",
  district: "Ajmer",
  state: "Rajasthan",
  postalCode: "305001",
  latitude: "26.48",
  longitude: "74.66",
};

export async function seedDelivery() {
  if (
    process.env.NODE_ENV === "production" ||
    (process.env.PAYMENT_PROVIDER && process.env.PAYMENT_PROVIDER !== "local")
  )
    throw new Error(
      "Delivery fixtures require local development and simulated payments.",
    );
  const [admin, seller, buyer, courier] = await Promise.all(
    ["admin", "wholesaler", "shopkeeper", "delivery"].map((role) =>
      db.user.findUniqueOrThrow({
        where: { email: `${role}@example.test` },
        select: { id: true, role: true, passwordHash: true },
      }),
    ),
  );
  const store = await db.store.findFirstOrThrow({
    where: { ownerId: seller.id, name: "Fictional Rampura Trading" },
  });
  for (const [vehicleType, maximumWeightKg, maximumVolumeCm3] of [
    ["BICYCLE", "15", "150000"],
    ["MOTORCYCLE", "30", "250000"],
    ["MINI_TRUCK", "750", "5000000"],
  ] as const)
    if (!(await db.vehicleCapacity.findUnique({ where: { vehicleType } })))
      await configureCapacity(admin, {
        vehicleType,
        maximumWeightKg,
        maximumVolumeCm3,
        active: true,
      });
  if (
    !(await db.deliveryPayoutPolicy.findFirst({
      where: { active: true, vehicleType: null, effectiveTo: null },
    }))
  )
    await savePayoutPolicy(admin, {
      name: "Fictional delivery payout",
      vehicleType: null,
      basePayout: "40",
      pickupDistanceRate: "2",
      deliveryDistanceRate: "6",
      weightRate: "1",
      minimumPayout: "40",
      maximumPayout: "500",
      active: true,
    });

  const category =
    (await db.category.findUnique({
      where: { slug: "delivery-demonstration" },
    })) ??
    (await saveCategory(admin, {
      name: "Delivery demonstration",
      slug: "delivery-demonstration",
      isActive: true,
      displayOrder: 99,
    }));
  async function listing(sku: string, name: string, charge: string) {
    const product =
      (await db.masterProduct.findUnique({ where: { sku } })) ??
      (await saveProduct(admin, {
        sku,
        name,
        slug: sku.toLowerCase(),
        categoryId: category.id,
        baseUnit: "GRAM",
        unitQuantity: "250",
        packagingType: "CARTON",
        unitsPerPackage: 8,
        netWeightGrams: "2000",
        grossWeightGrams: "2300",
        lengthCm: "35",
        widthCm: "25",
        heightCm: "20",
        mrp: "600",
        isActive: true,
      }));
    if (
      !(await db.productDeliveryCost.findUnique({
        where: { productId: product.id },
      }))
    )
      await updateProductDeliveryCost(admin, product.id, charge);
    return (
      (await db.storeProduct.findUnique({
        where: {
          storeId_productId: { storeId: store.id, productId: product.id },
        },
      })) ??
      (await createListing(seller, store.id, {
        productId: product.id,
        sellingPrice: "370",
        initialStock: 100,
        minimumOrderQuantity: 1,
        lowStockThreshold: 10,
      }))
    );
  }
  const retail = await listing(
    "DELIVERY-DEMO-CARTON",
    "Demonstration delivery carton",
    "70",
  );
  const loss = await listing(
    "DELIVERY-DEMO-LOSS",
    "Demonstration low-charge carton",
    "8",
  );
  const prepareCourier = async (userId: string) => {
    await db.user.updateMany({
      where: { id: userId, status: "PENDING_VERIFICATION" },
      data: { status: "ACTIVE" },
    });
    await db.deliveryPersonProfile.updateMany({
      where: { userId, availabilityStatus: { not: "BUSY" } },
      data: {
        verificationStatus: "VERIFIED",
        availabilityStatus: "AVAILABLE",
        vehicleType: "MOTORCYCLE",
        onboardingCompleted: true,
        currentLatitude: point.latitude,
        currentLongitude: point.longitude,
        locationUpdatedAt: new Date(),
      },
    });
  };
  await prepareCourier(courier.id);
  for (const scenario of scenarios) {
    const buyerEmail = `delivery-buyer-${scenario}@example.test`;
    const customer = await db.user.upsert({
      where: { email: buyerEmail },
      update: {},
      create: {
        role: "SHOPKEEPER",
        name: `Fictional buyer ${scenario}`,
        email: buyerEmail,
        passwordHash: buyer.passwordHash,
        shopkeeper: {
          create: {
            shopName: `Demo shop ${scenario}`,
            preferredSearchRadiusKm: 25,
          },
        },
      },
      select: { id: true, role: true },
    });
    if (await db.checkoutSession.findFirst({ where: { userId: customer.id } }))
      continue;
    const target =
      (await db.address.findFirst({ where: { userId: customer.id } })) ??
      (await saveAddress(customer, geometry));
    await saveMarketplaceLocation(customer, {
      mode: "select",
      addressId: target.id,
    });
    const selected = scenario === "loss" ? loss : retail;
    if (
      !(await db.cartItem.findFirst({
        where: { cart: { userId: customer.id }, storeProductId: selected.id },
      }))
    )
      await addToCart(customer, { listingId: selected.id, quantity: 2 });
    const { quoteHash } = await quoteCheckout(customer, target.id);
    const checkout = await confirmCheckout(customer, {
      addressId: target.id,
      method: "ONLINE",
      quoteHash,
      idempotencyKey: randomUUID(),
    });
    await simulatePayment(customer, checkout.id, "success");
    const order = (await getCheckout(customer, checkout.id)).orderByCheckout[0];
    for (const expectedStatus of ["PLACED", "ACCEPTED", "PROCESSING", "PACKED"])
      await updateOrder(seller, order.id, {
        action: "advance",
        expectedStatus,
      });
    const delivery = await db.delivery.findUniqueOrThrow({
      where: { orderId: order.id },
    });
    if (scenario === "unassigned") continue;
    const email = `delivery-partner-${scenario}@example.test`;
    const partner = await db.user.upsert({
      where: { email },
      update: {},
      create: {
        role: "DELIVERY_PERSON",
        name: `Fictional courier ${scenario}`,
        email,
        passwordHash: courier.passwordHash,
        deliveryPerson: { create: {} },
      },
      select: { id: true, role: true },
    });
    await prepareCourier(partner.id);
    const offer = await offerDelivery(delivery.id, admin, partner.id);
    if (scenario === "offered") continue;
    await respondToOffer(partner, offer, "accept");
    if (scenario === "assigned") continue;
    await operateDelivery(partner, delivery.id, {
      action: "advance",
      expected: "ASSIGNED",
    });
    await operateDelivery(partner, delivery.id, {
      action: "advance",
      expected: "EN_ROUTE_TO_PICKUP",
      reason: "Fictional GPS exception",
    });
    if (scenario === "pickup") continue;
    const pickup = await issueCode(seller, delivery.id, "PICKUP");
    await verifyCode(partner, delivery.id, {
      type: "PICKUP",
      code: pickup.code,
    });
    await operateDelivery(partner, delivery.id, {
      action: "advance",
      expected: "PICKED_UP",
    });
    if (scenario === "enroute") continue;
    if (scenario === "failed" || scenario === "returned") {
      await operateDelivery(partner, delivery.id, {
        action: "report",
        issueType: "CUSTOMER_UNAVAILABLE",
        description: "Fictional recipient was unavailable.",
      });
      if (scenario === "failed") continue;
      await operateDelivery(admin, delivery.id, {
        action: "return",
        reason: "Return to demonstration store for inspection.",
      });
      await operateDelivery(partner, delivery.id, {
        action: "advance",
        expected: "RETURN_REQUIRED",
      });
      const items = await db.orderItem.findMany({
        where: { orderId: order.id },
      });
      const returned = await issueCode(
        seller,
        delivery.id,
        "RETURN",
        items.map((item) => ({
          itemId: item.id,
          sellable: item.quantity,
          damaged: 0,
          missing: 0,
        })),
      );
      await verifyCode(partner, delivery.id, {
        type: "RETURN",
        code: returned.code,
      });
      continue;
    }
    await operateDelivery(partner, delivery.id, {
      action: "advance",
      expected: "OUT_FOR_DELIVERY",
      reason: "Fictional GPS exception",
    });
    const dropoff = await issueCode(customer, delivery.id, "DROPOFF");
    await verifyCode(partner, delivery.id, {
      type: "DROPOFF",
      code: dropoff.code,
    });
    if (Number(process.env.SETTLEMENT_HOLD_DAYS ?? 0) === 0) {
      const settlement = await createSettlement(admin, {
        recipientId: partner.id,
        idempotencyKey: randomUUID(),
      });
      await simulateSettlement(
        admin,
        settlement,
        scenario === "loss" ? "failure" : "success",
      );
    }
  }
}
