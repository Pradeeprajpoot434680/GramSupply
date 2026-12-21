import sharp from "sharp";
import { db } from "../src/lib/db";
import { saveMarketplaceLocation } from "../src/modules/marketplace/location";
import { createListing } from "../src/modules/store-products/service";
import {
  saveStore,
  reviewStore,
  setStoreStatus,
  verifyWholesaler,
} from "../src/modules/stores/service";
import { updateProductDeliveryCost } from "../src/modules/delivery-pricing/service";
import {
  uploadTradeImage,
  uploadsEnabled,
} from "../src/modules/storage/service";

import { register } from "../src/modules/auth/service";
import { updateProfile } from "../src/modules/users/service";

const hours = Array.from({ length: 7 }, (_, dayOfWeek) => ({
  dayOfWeek,
  isClosed: dayOfWeek === 6,
  openingTime: "08:00",
  closingTime: "21:00",
}));
export async function seedMarketplace(extraSellerPassword?: string) {
  const [shopkeeper, seller, admin] = await Promise.all(
    ["shopkeeper", "wholesaler", "admin"].map((role) =>
      db.user.findUniqueOrThrow({
        where: { email: `${role}@example.test` },
        select: { id: true, role: true },
      }),
    ),
  );
  const label = "Demo shop, Ajmer";
  const existing = await db.address.findFirst({
    where: { userId: shopkeeper.id, label },
  });
  const profile = await db.shopkeeperProfile.findUniqueOrThrow({
    where: { userId: shopkeeper.id },
    select: { selectedAddressId: true },
  });
  if (!profile.selectedAddressId) {
    await saveMarketplaceLocation(
      shopkeeper,
      existing
        ? { mode: "select", addressId: existing.id }
        : {
            mode: "create",
            address: {
              label,
              contactName: "Anita Patil",
              contactPhone: "9876501001",
              addressLine1: "17 Demonstration Market Road",
              addressLine2: "",
              village: "",
              landmark: "",
              city: "Ajmer",
              district: "Ajmer",
              state: "Rajasthan",
              postalCode: "305001",
              latitude: "26.4499",
              longitude: "74.6399",
            },
          },
    );
  }
  const products = await Promise.all(
    [
      ["COFFEE", "220"],
      ["RICE-25KG-BAG", "1050"],
      ["SUGAR-50KG-BAG", "2200"],
      ["POHA", "280"],
      ["CHANA", "650"],
    ].map(async ([sku, sellingPrice]) => ({
      productId: (await db.masterProduct.findUniqueOrThrow({ where: { sku } }))
        .id,
      sellingPrice,
    })),
  );

  async function stockStore(owner: typeof seller, storeId: string) {
    for (const product of products) {
      if (
        await db.storeProduct.findUnique({
          where: {
            storeId_productId: { storeId, productId: product.productId },
          },
        })
      )
        continue;
      await createListing(owner, storeId, {
        ...product,
        initialStock: 40,
        minimumOrderQuantity: 1,
        lowStockThreshold: 5,
      });
    }
  }

  if (extraSellerPassword) {
    const sellers = [
      {
        name: "Sunita Sharma",
        businessName: "Ajmer Grocery Wholesale",
        email: "wholesaler-ajmer@example.test",
        phone: "9876501011",
        latitude: 26.452,
        longitude: 74.649,
      },
      {
        name: "Imran Khan",
        businessName: "Pushkar Wholesale Depot",
        email: "wholesaler-pushkar@example.test",
        phone: "9876501012",
        latitude: 26.483,
        longitude: 74.593,
      },
    ];
    for (const {
      name,
      businessName,
      email,
      phone,
      latitude,
      longitude,
    } of sellers) {
      const owner =
        (await db.user.findUnique({
          where: { email },
          select: { id: true, role: true },
        })) ??
        (await register({
          name,
          email,
          phone,
          role: "WHOLESALER",
          password: extraSellerPassword,
          confirmPassword: extraSellerPassword,
          terms: true,
        }));
      await updateProfile(owner, {
        name,
        phone,
        businessName,
        businessDescription: "Fictional wholesale grocery supplier",
        gstNumber: "",
      });
      const profile = await db.wholesalerProfile.findUniqueOrThrow({
        where: { userId: owner.id },
      });
      if (profile.verificationStatus !== "VERIFIED")
        await verifyWholesaler(admin, owner.id);
      const existing = await db.store.findFirst({
        where: { ownerId: owner.id, name: businessName },
      });
      const store =
        existing ??
        (await saveStore(owner, {
          name: businessName,
          contactName: name,
          contactEmail: email,
          contactPhone: phone,
          addressLine1: "24 Demonstration Market Road",
          city: "Ajmer",
          district: "Ajmer",
          state: "Rajasthan",
          postalCode: "305001",
          latitude,
          longitude,
          minimumOrderAmount: "500",
          hours,
        }));
      if (!existing)
        await reviewStore(admin, store.id, { operation: "APPROVE" });
      if (existing?.status !== "SUSPENDED") await stockStore(owner, store.id);
    }
  }

  const demoStores = [
    {
      name: "Fictional Rampura Trading",
      latitude: 26.456,
      longitude: 74.657,
      city: "Ajmer",
      status: "ACTIVE",
    },
    {
      name: "Fictional Saraswati Wholesale",
      latitude: 26.435,
      longitude: 74.62,
      city: "Ajmer",
      status: "TEMPORARILY_CLOSED",
    },
    {
      name: "Fictional Ajmer Supply Centre",
      latitude: 26.43,
      longitude: 74.652,
      city: "Ajmer",
      status: "SUSPENDED",
    },
    {
      name: "Fictional Jaipur Provision Depot",
      latitude: 26.9124,
      longitude: 75.7873,
      city: "Jaipur",
      status: "ACTIVE",
    },
  ] as const;
  for (const { status, ...entry } of demoStores) {
    if (
      await db.store.findFirst({
        where: { ownerId: seller.id, name: entry.name },
        select: { id: true },
      })
    )
      continue;
    const store = await saveStore(seller, {
      ...entry,
      contactName: "Ravi Deshmukh",
      contactPhone: "9876501002",
      contactEmail: "wholesaler@example.test",
      addressLine1: "8 Illustration Market Road",
      district: entry.city,
      state: "Rajasthan",
      postalCode: entry.city === "Jaipur" ? "302001" : "305001",
      minimumOrderAmount: "700",
      hours,
    });
    await reviewStore(admin, store.id, { operation: "APPROVE" });
    if (entry.name !== "Fictional Rampura Trading")
      await stockStore(seller, store.id);
    if (status === "SUSPENDED")
      await reviewStore(admin, store.id, { operation: "SUSPEND" });
    if (status === "TEMPORARILY_CLOSED")
      await setStoreStatus(seller, store.id, status);
  }
  const [biscuit, coffee, rampura, pushkar] = await Promise.all([
    db.masterProduct.findUniqueOrThrow({ where: { sku: "PARLEG-100G-C120" } }),
    db.masterProduct.findUniqueOrThrow({ where: { sku: "COFFEE" } }),
    db.store.findFirstOrThrow({
      where: { ownerId: seller.id, name: "Fictional Rampura Trading" },
    }),
    db.store.findFirstOrThrow({
      where: { ownerId: seller.id, name: "Pushkar Dry Goods Hub" },
    }),
  ]);
  if (
    !(await db.productDeliveryCost.findUnique({
      where: { productId: coffee.id },
    }))
  )
    await updateProductDeliveryCost(admin, coffee.id, "0");
  for (const [index, store] of [rampura, pushkar].entries()) {
    for (const [product, sellingPrice] of [
      [biscuit, index ? "440" : "445"],
      [coffee, "220"],
    ] as const) {
      if (
        !(await db.storeProduct.findUnique({
          where: {
            storeId_productId: { storeId: store.id, productId: product.id },
          },
        }))
      )
        await createListing(seller, store.id, {
          productId: product.id,
          sellingPrice,
          initialStock: 35,
          minimumOrderQuantity: product.id === biscuit.id ? 2 : 1,
          lowStockThreshold: 5,
        });
    }
  }
  if (process.env.STORAGE_PROVIDER === "local" && uploadsEnabled()) {
    const box = await sharp({
      create: { width: 224, height: 136, channels: 3, background: "#15803d" },
    })
      .png()
      .toBuffer();
    const stripe = await sharp({
      create: { width: 224, height: 22, channels: 3, background: "#f59e0b" },
    })
      .png()
      .toBuffer();
    const demoImage = await sharp({
      create: { width: 512, height: 320, channels: 3, background: "#edf5eb" },
    })
      .composite([
        { input: box, top: 92, left: 144 },
        { input: stripe, top: 149, left: 144 },
      ])
      .png()
      .toBuffer();
    const image = new File([Uint8Array.from(demoImage)], "demo-package.png");
    if (
      !(await db.masterProductImage.findFirst({
        where: { productId: biscuit.id },
      }))
    )
      await uploadTradeImage(
        admin,
        "product",
        biscuit.id,
        image,
        "Illustrative wholesale carton",
      );
    if (!rampura.logoUrl)
      await uploadTradeImage(
        seller,
        "store-logo",
        rampura.id,
        image,
        "Fictional Rampura logo",
      );
    if (!rampura.coverImageUrl)
      await uploadTradeImage(
        seller,
        "store-cover",
        rampura.id,
        image,
        "Illustrative Rampura store cover",
      );
  }
}
