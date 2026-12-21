import { readiness } from "@/modules/operations/health";
export const dynamic = "force-dynamic";
export async function GET() {
  const { ready } = await readiness();
  return Response.json(
    { status: ready ? "READY" : "UNAVAILABLE" },
    { status: ready ? 200 : 503, headers: { "Cache-Control": "no-store" } },
  );
}
