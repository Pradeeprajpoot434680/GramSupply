import { Prisma } from "@prisma/client";
import { expect, it } from "vitest";
import { payout } from "@/modules/deliveries/dispatch";
import { shipment } from "@/modules/deliveries/shipment";
import { rupees } from "@/components/seller/common";

const d = (value: string) => new Prisma.Decimal(value);
it("calculates payout in rupees with exact weight and distance rates and applies policy caps", () => {
  const policy = {
    basePayout: d("35.25"),
    pickupDistanceRate: d("2.15"),
    deliveryDistanceRate: d("4.75"),
    weightRate: d("1.10"),
    minimumPayout: d("40"),
    maximumPayout: d("80"),
  };
  expect(payout(policy, d("1.125"), d("4.055"), d("2500")).toFixed(2)).toBe(
    "59.68",
  );
  expect(payout(policy, d("0"), d("0"), d("0")).toFixed(2)).toBe("40.00");
  expect(payout(policy, d("25"), d("50"), d("50000")).toFixed(2)).toBe("80.00");
});
it("reports missing weight and dimensions separately and preserves fractional measurements", () => {
  const line = {
    quantity: 2,
    netWeightGrams: null,
    grossWeightGrams: d("321.25"),
    lengthCm: d("12.4"),
    widthCm: d("8.1"),
    heightCm: d("2.8"),
  };
  const complete = shipment([line]);
  expect(complete.packageCount).toBe(2n);
  expect(complete.totalWeightGrams?.toFixed(3)).toBe("642.500");
  expect(complete.totalVolumeCm3?.toFixed(3)).toBe("562.464");
  const missing = shipment([
    line,
    { ...line, grossWeightGrams: null, widthCm: null },
  ]);
  expect(missing.totalWeightGrams).toBeNull();
  expect(missing.totalVolumeCm3).toBeNull();
  expect(rupees(d("-0.05"))).toBe("−₹0.05");
});
