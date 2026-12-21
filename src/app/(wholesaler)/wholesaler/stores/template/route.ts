import { requireRole } from "@/lib/authorization";
import { csvColumns } from "@/modules/store-products/import";
export async function GET() {
  try {
    await requireRole("WHOLESALER");
  } catch {
    return new Response(null, { status: 403 });
  }
  return new Response(
    `${csvColumns.join(",")}\r\nPARLEG-100G-C120,450.00,100,1,10,PG001\r\n`,
    {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition":
          'attachment; filename="gramsupply-product-template.csv"',
        "cache-control": "private, no-store",
      },
    },
  );
}
