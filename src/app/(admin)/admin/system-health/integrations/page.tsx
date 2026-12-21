import { dashboardUser } from "@/lib/authorization";
import { integrationStatus } from "@/modules/operations/integrations";

export default async function Page() {
  await dashboardUser("ADMIN");
  const rows = await integrationStatus(true);
  return (
    <main className="wrap space-y-4 py-8">
      <h1 className="text-3xl font-bold">Integration status</h1>
      {rows.map((row) => (
        <article key={row.name} className="panel space-y-1">
          <h2 className="font-semibold">{row.name}</h2>
          <p>
            {row.provider} · {row.status}
          </p>
          <p>{row.detail}</p>
        </article>
      ))}
    </main>
  );
}
