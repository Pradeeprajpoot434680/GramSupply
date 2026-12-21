import { Prisma } from "@prisma/client";
import { describe, expect, it } from "vitest";
import { itemPricing, sumPricing } from "@/modules/cart/pricing";
import { cartChange } from "@/modules/cart/service";

describe("marketplace pricing boundaries", () => {
  it("uses exact decimal per-package pricing across stores", () => {
    const amount = sumPricing([
      itemPricing(new Prisma.Decimal("0.10"), new Prisma.Decimal("0.03"), 3),
      itemPricing(new Prisma.Decimal("12.20"), new Prisma.Decimal("0"), 2),
    ]);
    expect([
      amount.products.toFixed(2),
      amount.shipping.toFixed(2),
      amount.total.toFixed(2),
    ]).toEqual(["24.70", "0.09", "24.79"]);
  });
  it("rejects client-supplied money and invalid quantities", () => {
    const listingId = "761aaeff-d550-4ceb-8eba-437eb0ffabb0";
    expect(cartChange.safeParse({ listingId, quantity: "3" }).success).toBe(
      true,
    );
    for (const input of [
      { quantity: 0 },
      { quantity: 1.5 },
      { quantity: 1, deliveryCost: "0" },
      { quantity: 1, sellingPrice: "1" },
    ])
      expect(cartChange.safeParse({ listingId, ...input }).success).toBe(false);
  });
});
