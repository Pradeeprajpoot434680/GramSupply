import { revalidatePath } from "next/cache";
import { dashboardUser, requireRole } from "@/lib/authorization";
import { pageQuery, type Query } from "@/lib/trade";
import { PageLinks } from "@/components/seller/common";
import {
  deadLetters,
  replayStorageDeletion,
} from "@/modules/operations/dead-letter";

async function replay(form: FormData) {
  "use server";
  await replayStorageDeletion(await requireRole("ADMIN"), {
    id: form.get("id"),
    reason: form.get("reason"),
  });
  revalidatePath("/admin/operations/dead-letter");
}

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Query>;
}) {
  const actor = await dashboardUser("ADMIN");
  const query = await searchParams;
  const { page, pageSize, skip } = pageQuery(query);
  const { summary, rows } = await deadLetters(actor, skip, pageSize + 1);
  return (
    <main className="wrap space-y-4 py-8">
      <h1 className="text-3xl font-bold">Dead letters</h1>
      <p>
        {summary.count} unresolved
        {summary.oldest && ` · Oldest ${summary.oldest.toISOString()}`}
      </p>
      {rows.slice(0, pageSize).map((row) => (
        <article className="panel space-y-2" key={`${row.kind}:${row.id}`}>
          <h2 className="font-semibold">
            {row.kind === "mail" ? "Email delivery" : "Storage cleanup"}
          </h2>
          <p>
            {row.attempts} attempts · {row.failedAt.toISOString()}
          </p>
          <p>{row.code.toLowerCase().replaceAll("_", " ")}</p>
          <p className="break-all text-sm">{row.id}</p>
          {row.kind === "storage" && (
            <form action={replay} className="space-y-2">
              <input name="id" type="hidden" value={row.id} />
              <label className="block">
                Retry reason{" "}
                <input
                  className="input"
                  name="reason"
                  required
                  minLength={5}
                  maxLength={300}
                />
              </label>
              <button className="button button-secondary">
                Schedule cleanup retry
              </button>
            </form>
          )}
        </article>
      ))}
      <PageLinks
        result={{ page, hasNext: rows.length > pageSize }}
        query={query}
      />
    </main>
  );
}
