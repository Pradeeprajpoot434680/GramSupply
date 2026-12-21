import Link from "next/link";
import { pageQuery, type Query } from "@/lib/trade";
import { PageLinks } from "@/components/seller/common";
import { dashboardUser } from "@/lib/authorization";
import { db } from "@/lib/db";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  await dashboardUser("ADMIN");
  const query = await searchParams;
  const { page, pageSize, skip } = pageQuery(query);
  const rows = await db.jobExecution.findMany({
    orderBy: [{ startedAt: "desc" }, { id: "desc" }],
    skip,
    take: pageSize + 1,
  });
  return (
    <main className="wrap space-y-4 py-8">
      <h1 className="text-3xl font-bold">Scheduled job history</h1>
      <nav className="flex flex-wrap gap-4">
        <Link href="/admin/operations/dead-letter">Review dead letters</Link>
        <Link href="/admin/operations/maintenance">Commerce maintenance</Link>
      </nav>
      {!rows.length && <p className="panel">No jobs have run.</p>}
      {rows.slice(0, pageSize).map((row) => (
        <article className="panel" key={row.id}>
          <h2 className="font-semibold">
            {row.jobName} · {row.status.toLowerCase()}
          </h2>
          <p>
            {row.startedAt.toLocaleString("en-IN", {
              timeZone: "Asia/Kolkata",
            })}{" "}
            · {row.processedCount} processed · {row.failedCount} issues
          </p>
          {row.errorSummary && <p>{row.errorSummary}</p>}
        </article>
      ))}
      <PageLinks
        result={{ page, hasNext: rows.length > pageSize }}
        query={query}
      />
    </main>
  );
}
