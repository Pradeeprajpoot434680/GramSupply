import "dotenv/config";
import { db } from "@/lib/db";
import { applicationEnvironment } from "@/config/environment";

export async function requirePerformanceDatabase() {
  const target = new URL(process.env.DATABASE_URL ?? "postgresql://invalid/");
  if (
    applicationEnvironment() !== "development" ||
    target.protocol !== "postgresql:" ||
    !["localhost", "127.0.0.1", "[::1]"].includes(target.hostname) ||
    target.pathname !== "/gramsupply_perf"
  )
    throw new Error(
      "Use a disposable loopback database named gramsupply_perf.",
    );
  const [identity] = await db.$queryRaw<
    { name: string }[]
  >`SELECT current_database() AS name`;
  if (identity?.name !== "gramsupply_perf")
    throw new Error("The connected database is not the performance fixture.");
}
