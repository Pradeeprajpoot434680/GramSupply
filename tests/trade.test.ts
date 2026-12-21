import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { money } from "@/lib/trade";
import { storeInput as storeSchema } from "@/modules/stores/validation";
import { parseCsv } from "@/modules/store-products/import";
import { newListing } from "@/modules/store-products/validation";
import { productInput as productSchema } from "@/modules/catalog/validation";
import { resultingStock, stockInput } from "@/modules/inventory/service";
import { validateImage } from "@/modules/storage/service";
import {
  storeInput,
  productInput,
  listingInput,
  csvHeader,
} from "./trade-fixtures";
const id = "d3606bc7-4037-44b0-9c62-6517bd287cc9";

describe("Phase 2 domain inputs", () => {
  it("checks coordinates and operating hours, clears times on closed days", () => {
    expect(storeSchema.parse(storeInput()).hours[6].openingTime).toBeNull();
    expect(storeSchema.safeParse(storeInput("Invalid", 91, 74)).success).toBe(
      false,
    );
    expect(storeSchema.safeParse(storeInput("Invalid", 26, 181)).success).toBe(
      false,
    );
    const input = storeInput();
    input.hours[0].closingTime = "08:00";
    expect(storeSchema.safeParse(input).success).toBe(false);
  });
  it("rejects invalid quantities, money, and seller-controlled delivery cost", () => {
    expect(money.safeParse("0").success).toBe(true);
    for (const amount of ["-1", "1.003", "1e2", "NaN"])
      expect(money.safeParse(amount).success).toBe(false);
    expect(
      newListing.safeParse({ ...listingInput(id), sellingPrice: "0.00" })
        .success,
    ).toBe(false);
    expect(
      newListing.safeParse({
        ...listingInput(id),
        minimumOrderQuantity: 2,
        maximumOrderQuantity: 1,
      }).success,
    ).toBe(false);
    expect(
      newListing.safeParse({ ...listingInput(id), deliveryCost: "0.00" })
        .success,
    ).toBe(false);
    expect(
      productSchema.safeParse({
        ...productInput(id, "PRODUCT"),
        packagingType: "SINGLE",
      }).success,
    ).toBe(false);
  });
  it("validates inventory reasons and protects reserved stock", () => {
    expect(
      stockInput.safeParse({ operation: "STOCK_OUT", quantity: 1 }).success,
    ).toBe(false);
    expect(
      stockInput.safeParse({
        operation: "ADJUSTMENT",
        quantity: 0,
        reason: "Recount",
      }).success,
    ).toBe(true);
    expect(resultingStock(8, 2, "STOCK_OUT", 6)).toBe(2);
    expect(() => resultingStock(8, 2, "STOCK_OUT", 7)).toThrow(/reserved/);
  });
  it("parses quoted CSV and rejects the wrong or oversized file", () => {
    expect(parseCsv(`\uFEFF${csvHeader}\r\n"ONE",450,1,1,0,X\r\n`)).toEqual([
      { row: 2, columns: ["ONE", "450", "1", "1", "0", "X"] },
    ]);
    expect(() => parseCsv("wrong,header\nX,Y")).toThrow(/template/);
    expect(() => parseCsv("x".repeat(131073))).toThrow(/128 KB/);
  });
  it("checks image content and dimensions and normalizes it to WebP", async () => {
    const png = await sharp({
      create: { width: 48, height: 32, channels: 3, background: "green" },
    })
      .png()
      .toBuffer();
    const result = await validateImage(
      new File([Uint8Array.from(png)], "product.png"),
    );
    expect(await sharp(result).metadata()).toMatchObject({
      format: "webp",
      width: 48,
      height: 32,
    });
    await expect(
      validateImage(new File(["<svg/>"], "product.png", { type: "image/png" })),
    ).rejects.toThrow(/JPEG/);
  });
});
