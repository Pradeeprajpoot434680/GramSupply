import { spawn } from "node:child_process";
import { once } from "node:events";
import { PrismaClient } from "@prisma/client";
import { isLocalApplication } from "@/config/environment";

const hosts = ["127.0.0.1", "localhost", "[::1]"];

export function databaseTarget(raw: string | undefined, restore = false) {
  if (!isLocalApplication() || !raw)
    throw new Error("Configure an explicit development database URL.");
  const url = new URL(raw);
  const name = url.pathname.slice(1);
  if (
    url.protocol !== "postgresql:" ||
    !hosts.includes(url.hostname) ||
    url.search ||
    url.hash ||
    !url.username ||
    !url.password ||
    !(restore
      ? /^gramsupply_restore_[a-z0-9_]+$/.test(name)
      : /^gramsupply(?:_[a-z0-9_]+)?$/.test(name))
  )
    throw new Error(
      "Database target must be an authorized loopback GramSupply database.",
    );
  const host = url.hostname.replace(/^\[(.*)\]$/, "$1");
  const env = {
    PATH: process.env.PATH,
    NODE_ENV: process.env.NODE_ENV,
    PGHOST: host,
    PGPORT: url.port || "5432",
    PGDATABASE: name,
    PGUSER: decodeURIComponent(url.username),
    PGPASSWORD: decodeURIComponent(url.password),
    PGCONNECT_TIMEOUT: "5",
    PGAPPNAME: "gramsupply-recovery",
  };
  return { raw, name, env };
}
export type DatabaseTarget = ReturnType<typeof databaseTarget>;

export function connect(target: DatabaseTarget) {
  return new PrismaClient({ datasourceUrl: target.raw });
}

export function pg(
  command: "pg_dump" | "pg_restore",
  args: string[],
  target?: DatabaseTarget,
) {
  const child = spawn(command, args, {
    env: target?.env ?? {
      PATH: process.env.PATH,
      NODE_ENV: process.env.NODE_ENV,
    },
    timeout: 300_000,
    stdio: ["ignore", "pipe", "pipe"],
  });
  // Keep provider errors and connection metadata out of the operator report.
  child.stderr.resume();
  const completion = once(child, "close").then(([code]) => {
    if (code !== 0)
      throw new Error(
        `${command} failed. Check client version, permissions and connectivity.`,
      );
  });
  void completion.catch(() => {});
  return { child, completion };
}
