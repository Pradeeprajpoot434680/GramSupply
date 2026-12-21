import { requireAnyRole } from "@/lib/authorization";
import { privateRead } from "@/lib/private-api";
import { missing } from "@/lib/trade";
import { getOrder } from "@/modules/orders/service";

const escape = (value: unknown) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (char) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        char
      ]!,
  );
function snapshot(value: unknown, keys: string[]) {
  if (!value || typeof value !== "object") return "";
  const object = value as Record<string, unknown>;
  return keys
    .map((key) => object[key])
    .filter((value) => typeof value === "string" && value)
    .map(escape)
    .join(", ");
}

export async function GET(
  request: Request,
  { params }: { params: Promise<{ orderId: string }> },
) {
  try {
    const actor = await requireAnyRole(["SHOPKEEPER", "WHOLESALER", "ADMIN"]);
    const order = await getOrder(actor, (await params).orderId);
    const payment = new URL(request.url).searchParams.get("type") === "payment";
    const receipt =
      order.invoiceByOrder.find(
        (row) =>
          row.documentType === (payment ? "PAYMENT_RECEIPT" : "ORDER_RECEIPT"),
      ) ?? missing("Receipt");
    const heading = payment
      ? "GramSupply development payment receipt"
      : "GramSupply development receipt";
    const addressKeys = [
      "addressLine1",
      "addressLine2",
      "village",
      "city",
      "district",
      "state",
      "postalCode",
    ];
    const rows = order.orderItemByOrder
      .map(
        (item) =>
          `<tr><td>${escape(item.productName)}</td><td>${item.quantity}</td><td>${item.unitSellingPrice.toFixed(2)}</td><td>${item.deliverySubtotal.toFixed(2)}</td><td>${item.totalAmount.toFixed(2)}</td></tr>`,
      )
      .join("");
    const body = `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${heading}</title><style>body{font:16px system-ui;color:#222;max-width:800px;margin:2rem auto;padding:1rem}table{width:100%;border-collapse:collapse}td,th{padding:.6rem;border-bottom:1px solid #ddd;text-align:left}h1{font-size:1.8rem}</style>
      <h1>${heading}</h1><p>${escape(receipt.invoiceNumber)} · ${receipt.issuedAt.toISOString().slice(0, 10)}</p><p>Order ${escape(order.orderNumber)} · ${escape(order.currency)}</p>
      <p>Seller ${snapshot(receipt.sellerSnapshot, ["name", ...addressKeys])}</p><p>Buyer ${snapshot(receipt.buyerSnapshot, ["contactName", ...addressKeys])}</p>
      <table><thead><tr><th>Product</th><th>Packages</th><th>Unit price</th><th>Delivery</th><th>Total</th></tr></thead><tbody>${rows}</tbody></table>
      <p>Products ${order.productSubtotal.toFixed(2)} · Delivery ${order.deliverySubtotal.toFixed(2)} · Included tax ${order.taxAmount.toFixed(2)}</p>
      <p><strong>Total ${order.totalAmount.toFixed(2)} ${escape(order.currency)}</strong> · Payment ${escape(order.paymentStatus.replaceAll("_", " "))}</p>`;
    return new Response(body, {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "Content-Security-Policy":
          "default-src 'none'; style-src 'unsafe-inline'",
        "Content-Disposition": `attachment; filename="${receipt.invoiceNumber}.html"`,
      },
    });
  } catch (error) {
    return privateRead(async () => {
      throw error;
    });
  }
}
