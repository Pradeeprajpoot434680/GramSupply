import { privateRead } from "@/lib/private-api";
import { requireRole } from "@/lib/authorization";
import { db } from "@/lib/db";
import { pageQuery } from "@/lib/trade";
export function GET(request: Request) {
  return privateRead(async () => {
    await requireRole("ADMIN");
    const { skip, pageSize } = pageQuery(
      Object.fromEntries(new URL(request.url).searchParams),
    );
    return db.checkoutSession.findMany({
      skip,
      take: pageSize,
      orderBy: { createdAt: "desc" },
      omit: { requestHash: true, quoteHash: true, idempotencyKey: true },
    });
  });
}
