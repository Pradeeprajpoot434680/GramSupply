import { Prisma } from "@prisma/client";

export function itemPricing(
  price: Prisma.Decimal,
  delivery: Prisma.Decimal,
  quantity: number,
) {
  const products = price.mul(quantity);
  const shipping = delivery.mul(quantity);
  return { products, shipping, total: products.plus(shipping) };
}
export function sumPricing(lines: ReturnType<typeof itemPricing>[]) {
  const products = lines.reduce(
    (sum, line) => sum.plus(line.products),
    new Prisma.Decimal(0),
  );
  const shipping = lines.reduce(
    (sum, line) => sum.plus(line.shipping),
    new Prisma.Decimal(0),
  );
  return { products, shipping, total: products.plus(shipping) };
}
