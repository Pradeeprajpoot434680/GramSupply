import { PageLinks } from "@/components/seller/common";
import { dashboardUser } from "@/lib/authorization";
import { db } from "@/lib/db";
import { ReviewForm } from "@/components/reviews/form";
import { pageQuery, type Query } from "@/lib/trade";
import { PurchaseReviewStatus } from "@prisma/client";
import { z } from "zod";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  await dashboardUser("ADMIN");
  const query = await searchParams;
  const { page, pageSize, skip } = pageQuery(query);
  const status = z.enum(PurchaseReviewStatus).safeParse(query.status).data;
  const rows = await db.purchaseReview.findMany({
    where: { status },
    include: {
      reports: { take: 10, select: { id: true, reason: true } },
      order: { select: { orderNumber: true } },
    },
    orderBy: [{ status: "asc" }, { updatedAt: "desc" }, { id: "desc" }],
    skip,
    take: pageSize + 1,
  });
  return (
    <main className="wrap space-y-4 py-8">
      <h1 className="text-3xl font-bold">Review moderation</h1>
      <form method="get" className="panel flex flex-wrap items-center gap-2">
        <label>
          Status{" "}
          <select
            name="status"
            defaultValue={status ?? ""}
            className="rounded border p-2"
          >
            <option value="">All</option>
            {Object.values(PurchaseReviewStatus).map((value) => (
              <option key={value}>{value}</option>
            ))}
          </select>
        </label>
        <button className="button button-outline">Filter</button>
      </form>
      {!rows.length && <p className="panel">No reviews match the filter.</p>}
      {rows.slice(0, pageSize).map((row) => (
        <article className="panel space-y-2" key={row.id}>
          <h2 className="font-semibold">
            {row.kind} · {row.rating}/5 · {row.status}
          </h2>
          <p className="break-all">{row.order.orderNumber}</p>
          <p className="whitespace-pre-wrap break-words">{row.comment}</p>
          {row.reports.map((report) => (
            <p key={report.id}>Report · {report.reason}</p>
          ))}
          <ReviewForm action="moderate" id={row.id} label="Save decision">
            <input
              type="hidden"
              name="revision"
              value={row.updatedAt.toISOString()}
            />
            <label>
              Decision{" "}
              <select name="status" className="rounded border p-2">
                <option value="PUBLISHED">Publish</option>
                <option value="HIDDEN">Hide</option>
              </select>
            </label>
            <label className="grid gap-1">
              Reason
              <input
                name="reason"
                className="rounded border p-2"
                minLength={3}
                maxLength={500}
                required
              />
            </label>
          </ReviewForm>
        </article>
      ))}
      <PageLinks
        result={{ page, hasNext: rows.length > pageSize }}
        query={query}
      />
    </main>
  );
}
