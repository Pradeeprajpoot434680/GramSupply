export const storeInput = (
  name = "Ajmer Test Wholesale",
  latitude = 26.4499,
  longitude = 74.6399,
) => ({
  name,
  contactName: "Store Manager",
  contactPhone: "9876543210",
  contactEmail: "store@example.test",
  addressLine1: "10 Village Road",
  city: "Ajmer",
  district: "Ajmer",
  state: "Rajasthan",
  postalCode: "305001",
  latitude,
  longitude,
  minimumOrderAmount: "500.00",
  hours: Array.from({ length: 7 }, (_, dayOfWeek) => ({
    dayOfWeek,
    isClosed: dayOfWeek === 6,
    openingTime: "09:00",
    closingTime: "18:00",
  })),
});
export const productInput = (categoryId: string, code: string) => ({
  name: `Test Biscuit ${code}`,
  sku: code,
  slug: code.toLowerCase(),
  categoryId,
  baseUnit: "GRAM",
  unitQuantity: "100",
  packagingType: "CARTON",
  unitsPerPackage: 120,
  mrp: "900.00",
  isActive: true,
});
export const listingInput = (productId: string, initialStock = 15) => ({
  productId,
  initialStock,
  sellingPrice: "450.00",
  minimumOrderQuantity: 1,
  lowStockThreshold: 5,
});
export const csvHeader =
  "master_product_sku,selling_price,stock,minimum_order_quantity,low_stock_threshold,seller_sku";
