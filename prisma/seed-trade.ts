import { db } from "../src/lib/db";
import {
  saveBrand,
  saveCategory,
  saveProduct,
} from "../src/modules/catalog/service";
import {
  saveStore,
  reviewStore,
  verifyWholesaler,
} from "../src/modules/stores/service";
import { createListing } from "../src/modules/store-products/service";
import { changeStock } from "../src/modules/inventory/service";
import { updateProductDeliveryCost } from "../src/modules/delivery-pricing/service";
import {
  reviewRequest,
  submitRequest,
} from "../src/modules/product-requests/service";
import { slugify } from "../src/lib/trade";
import type { PackagingType, ProductUnit } from "@prisma/client";

const categoryNames = [
  "Grocery and staples",
  "Snacks and biscuits",
  "Beverages",
  "Personal care",
  "Household cleaning",
  "Packaged foods",
  "Dairy and breakfast",
  "Stationery",
];
const brandNames = [
  "Parle",
  "Britannia",
  "Tata",
  "Fortune",
  "Lux",
  "Surf Excel",
  "Colgate",
  "Amul",
  "Nescafé",
  "Classmate",
];
type Example = [
  string,
  string,
  number,
  number | null,
  ProductUnit,
  number,
  PackagingType,
  number,
  number | null,
  number | null,
];
const examples: Example[] = [
  [
    "PARLEG-100G-C120",
    "Parle-G 100g",
    1,
    0,
    "GRAM",
    100,
    "CARTON",
    120,
    12000,
    15,
  ],
  [
    "GOODDAY-48",
    "Good Day Biscuits",
    1,
    1,
    "GRAM",
    100,
    "CARTON",
    48,
    4800,
    12,
  ],
  [
    "TATASALT-1KG-P25",
    "Tata Salt 1kg",
    0,
    2,
    "KILOGRAM",
    1,
    "PACK",
    25,
    25000,
    30,
  ],
  [
    "OIL-1L-C12",
    "Fortune Cooking Oil 1L",
    0,
    3,
    "LITER",
    1,
    "CARTON",
    12,
    null,
    30,
  ],
  ["RICE-25KG-BAG", "Rice", 0, null, "KILOGRAM", 25, "BAG", 1, 25000, 60],
  [
    "WHEAT-10KG-BAG",
    "Wheat Flour",
    0,
    null,
    "KILOGRAM",
    10,
    "BAG",
    1,
    10000,
    25,
  ],
  ["SUGAR-50KG-BAG", "Sugar", 0, null, "KILOGRAM", 50, "BAG", 1, 50000, 100],
  ["LUX-100G-B48", "Lux Soap 100g", 3, 4, "GRAM", 100, "BOX", 48, 4800, 15],
  [
    "SURF-1KG-C10",
    "Surf Excel 1kg",
    4,
    5,
    "KILOGRAM",
    1,
    "CARTON",
    10,
    10000,
    25,
  ],
  ["COLGATE-B24", "Colgate Toothpaste", 3, 6, "GRAM", 100, "BOX", 24, 2400, 10],
  ["AMUL-OATS", "Amul Oats", 6, 7, "GRAM", 500, "CARTON", 12, 6000, null],
  ["COFFEE", "Instant Coffee", 2, 8, "GRAM", 50, "BOX", 12, 600, null],
  ["NOTEBOOK", "Ruled Notebook", 7, 9, "PIECE", 1, "BOX", 24, null, null],
  [
    "VERMICELLI",
    "Roasted Vermicelli",
    5,
    null,
    "GRAM",
    400,
    "CARTON",
    24,
    9600,
    null,
  ],
  ["POHA", "Thick Poha", 0, null, "KILOGRAM", 1, "PACK", 10, 10000, null],
  ["CHANA", "Chana Dal", 0, null, "KILOGRAM", 1, "PACK", 10, 10000, null],
  ["JUICE", "Mango Drink", 2, null, "MILLILITER", 250, "CRATE", 24, null, null],
  [
    "CLEANSER",
    "Floor Cleaner",
    4,
    null,
    "MILLILITER",
    500,
    "CARTON",
    12,
    null,
    null,
  ],
  [
    "CRACKERS",
    "Jeera Crackers",
    1,
    null,
    "GRAM",
    150,
    "CARTON",
    24,
    3600,
    null,
  ],
  [
    "SOAP",
    "Hand Wash Refill",
    3,
    null,
    "MILLILITER",
    200,
    "BOX",
    24,
    null,
    null,
  ],
];
const locations = [
  ["Aravalli Trade Depot", 26.4499, 74.6399, "Ajmer"],
  ["Pushkar Dry Goods Hub", 26.4908, 74.5511, "Pushkar"],
  ["Beawar Provision Centre", 26.1007, 74.3202, "Beawar"],
  ["Kishangarh Retail Supply", 26.587, 74.859, "Kishangarh"],
  ["Nasirabad Stock House", 26.3041, 74.734, "Nasirabad"],
] as const;
export async function seedTrade() {
  const actorSelect = { id: true, role: true } as const;
  const [admin, seller] = await Promise.all([
    db.user.findUniqueOrThrow({
      where: { email: "admin@example.test" },
      select: actorSelect,
    }),
    db.user.findUniqueOrThrow({
      where: { email: "wholesaler@example.test" },
      select: actorSelect,
    }),
  ]);
  const categories = [];
  for (const name of categoryNames) {
    const slug = slugify(name);
    const existing = await db.category.findUnique({ where: { slug } });
    categories.push(
      existing ??
        (await saveCategory(admin, {
          name,
          slug,
          isActive: true,
          parentId: null,
          displayOrder: categories.length,
        })),
    );
  }
  const brands = [];
  for (const name of brandNames) {
    const slug = slugify(name);
    const existing = await db.brand.findUnique({ where: { slug } });
    brands.push(
      existing ?? (await saveBrand(admin, { name, slug, isActive: true })),
    );
  }
  const products: { id: string; sku: string }[] = [];
  for (const [
    code,
    name,
    category,
    brand,
    baseUnit,
    unitQuantity,
    packagingType,
    units,
    weight,
    cost,
  ] of examples) {
    for (const variant of [0, 1]) {
      const sku = variant ? `${code}-SINGLE` : code;
      const existing = await db.masterProduct.findUnique({ where: { sku } });
      const product =
        existing ??
        (await saveProduct(admin, {
          sku,
          name,
          slug: sku.toLowerCase(),
          categoryId: categories[category].id,
          brandId: brand === null ? null : brands[brand].id,
          baseUnit,
          unitQuantity: String(unitQuantity),
          packagingType: variant ? "SINGLE" : packagingType,
          unitsPerPackage: variant ? 1 : units,
          netWeightGrams:
            weight === null ? null : String(variant ? weight / units : weight),
          isActive: true,
        }));
      if (!existing && !variant && cost !== null)
        await updateProductDeliveryCost(admin, product.id, String(cost));
      products.push(product);
    }
  }
  const sellerProfile = await db.wholesalerProfile.findUniqueOrThrow({
    where: { userId: seller.id },
  });
  if (sellerProfile.verificationStatus !== "VERIFIED")
    await verifyWholesaler(admin, seller.id);
  const stores = [];
  for (const [name, latitude, longitude, city] of locations) {
    const index = stores.length;
    const existing = await db.store.findFirst({
      where: { ownerId: seller.id, name },
    });
    const store =
      existing ??
      (await saveStore(seller, {
        name,
        description: "Fictional development wholesale store",
        contactName: "Ravi Deshmukh",
        contactEmail: "wholesaler@example.test",
        contactPhone: "9876501002",
        addressLine1: "12 Demonstration Market Road",
        city,
        district: "Ajmer",
        state: "Rajasthan",
        postalCode: "305001",
        latitude,
        longitude,
        minimumOrderAmount: "500",
        hours: Array.from({ length: 7 }, (_, dayOfWeek) => ({
          dayOfWeek,
          isClosed: dayOfWeek === 6,
          openingTime: "09:00",
          closingTime: "18:00",
        })),
      }));
    if (!existing && index < 4)
      await reviewStore(admin, store.id, { operation: "APPROVE" });
    stores.push(store);
  }
  for (const [index, store] of stores.entries()) {
    const selection = Array.from(
      { length: 20 },
      (_, offset) => products[(index * 7 + offset) % products.length],
    );
    for (const [offset, product] of selection.entries()) {
      const existing = await db.storeProduct.findUnique({
        where: {
          storeId_productId: { storeId: store.id, productId: product.id },
        },
        select: { id: true },
      });
      if (existing) continue;
      const listing = await createListing(seller, store.id, {
        productId: product.id,
        sellingPrice:
          product.sku === "PARLEG-100G-C120"
            ? "450.00"
            : String(90 + offset * 25 + index * 5),
        initialStock: offset === 0 ? 0 : offset === 1 ? 3 : offset + 25,
        minimumOrderQuantity: 1,
        lowStockThreshold: 5,
      });
      if (offset === 2)
        await changeStock(seller, store.id, listing.id, {
          operation: "STOCK_IN",
          quantity: 8,
          reason: "Example replenishment",
        });
    }
  }
  const names = ["Rajasthan roasted millet mix", "Equivalent Parle-G carton"];
  for (const [index, productName] of names.entries()) {
    const store = stores[index];
    if (
      await db.productRequest.findFirst({
        where: { storeId: store.id, productName },
      })
    )
      continue;
    const request = await submitRequest(seller, {
      storeId: store.id,
      productName,
      packagingDetails:
        index === 0
          ? "Box of 24 packets of 250g"
          : "Carton of 120 × 100g packets",
    });
    if (index === 1)
      await reviewRequest(admin, request.id, {
        operation: "LINK",
        sku: "PARLEG-100G-C120",
        remarks: "Equivalent catalog package found.",
      });
  }
}
