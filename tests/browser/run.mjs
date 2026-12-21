import "dotenv/config";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { setTimeout as pause } from "node:timers/promises";
import { PrismaClient } from "@prisma/client";

const database = process.env.BROWSER_TEST_DATABASE_URL;
const parsed = database ? new URL(database) : null;
const phase6 = process.env.BROWSER_TEST_PHASE === "6";
const phase5 = process.env.BROWSER_TEST_PHASE === "5";
const phase4 = process.env.BROWSER_TEST_PHASE === "4";
const development = phase5 || phase4;
const exceptions =
  phase5 && process.env.BROWSER_DELIVERY_SCENARIO === "exceptions";
const databaseName = phase6
  ? "gramsupply_phase6_browser"
  : phase5
    ? exceptions
      ? "gramsupply_phase5_exceptions"
      : "gramsupply_phase5_browser"
    : phase4
      ? "gramsupply_phase4_browser"
      : "gramsupply_phase3_browser";
if (
  !parsed ||
  parsed.pathname !== `/${databaseName}` ||
  !["localhost", "127.0.0.1", "[::1]"].includes(parsed.hostname) ||
  database === process.env.DATABASE_URL ||
  database === process.env.DIRECT_URL
) {
  throw new Error(
    `Set BROWSER_TEST_DATABASE_URL to the separate loopback ${databaseName} database.`,
  );
}
const db = new PrismaClient({ datasourceUrl: database });
let deliveryFixtures;
try {
  const [identity] = await db.$queryRaw`SELECT current_database() AS name`;
  if (identity.name !== databaseName)
    throw new Error("Unexpected browser-test database.");
  if (exceptions) {
    const scenarios = ["unassigned", "offered", "failed"];
    const rows = await Promise.all(
      scenarios.map((name) =>
        db.delivery.findFirstOrThrow({
          where: {
            shopkeeper: { email: `delivery-buyer-${name}@example.test` },
          },
          select: {
            id: true,
            status: true,
            deliveryAssignmentByDelivery: {
              where: { status: "OFFERED" },
              select: { id: true },
            },
          },
        }),
      ),
    );
    if (
      rows[0].status !== "PENDING_ASSIGNMENT" ||
      rows[1].status !== "OFFERED" ||
      rows[2].status !== "DELIVERY_FAILED"
    )
      throw new Error(
        "Use freshly seeded fictional delivery exception fixtures.",
      );
    await db.$transaction([
      db.deliveryPersonProfile.updateMany({
        where: { availabilityStatus: "AVAILABLE" },
        data: { locationUpdatedAt: new Date(0) },
      }),
      db.deliveryAssignment.update({
        where: { id: rows[1].deliveryAssignmentByDelivery[0].id },
        data: { expiresAt: new Date(0) },
      }),
    ]);
    deliveryFixtures = Object.fromEntries(
      rows.map((row, i) => [scenarios[i], row.id]),
    );
  }
} finally {
  await db.$disconnect();
}

async function ready(url, child) {
  for (let attempts = 0; attempts < 60; attempts++) {
    if (child.exitCode !== null)
      throw new Error(`Local test process exited before ${url} was ready.`);
    try {
      if ((await fetch(url, { signal: AbortSignal.timeout(1000) })).ok) return;
    } catch {
      /* The local test server may still be starting. */
    }
    await pause(250);
  }
  throw new Error(`Timed out waiting for ${url}.`);
}
async function stop(child) {
  if (!child?.pid || child.exitCode !== null || child.signalCode !== null)
    return;
  const closed = once(child, "close");
  child.kill();
  await closed;
}
async function freePort() {
  const server = createServer().listen(0, "127.0.0.1");
  await once(server, "listening");
  const port = server.address().port;
  await new Promise((resolve, reject) =>
    server.close((error) => (error ? reject(error) : resolve())),
  );
  return port;
}
const appPort = await freePort();
let debugPort = await freePort();
while (debugPort === appPort) debugPort = await freePort();
const origin = `http://127.0.0.1:${appPort}`;
const debuggerOrigin = `http://127.0.0.1:${debugPort}`;
const profile = await mkdtemp(join(tmpdir(), "gramsupply-shopping-"));
let app, chrome;
try {
  app = spawn(
    process.execPath,
    [
      "node_modules/next/dist/bin/next",
      development ? "dev" : "start",
      "--hostname",
      "127.0.0.1",
      "--port",
      String(appPort),
    ],
    {
      env: {
        ...process.env,
        DATABASE_URL: database,
        DIRECT_URL: database,
        NEXTAUTH_URL: origin,
        APP_ENV: "development",
        EMAIL_PROVIDER: "smtp",
        EMAIL_FROM: "no-reply@gramsupply.test",
        SMTP_HOST: "127.0.0.1",
        SMTP_PORT: process.env.BROWSER_TEST_SMTP_PORT ?? "1025",
        SMTP_FROM: "no-reply@gramsupply.test",
        SMTP_SECURE: "false",
        SMTP_USER: "",
        SMTP_PASSWORD: "",
        ...(development ? { PAYMENT_PROVIDER: "local" } : {}),
      },
      stdio: ["ignore", "inherit", "inherit"],
    },
  );
  await ready(origin, app);
  chrome = spawn(
    process.env.CHROME_BIN ?? "google-chrome",
    [
      "--headless",
      "--disable-dev-shm-usage",
      "--no-first-run",
      "--disable-background-networking",
      `--user-data-dir=${profile}`,
      `--remote-debugging-port=${debugPort}`,
      "about:blank",
    ],
    { stdio: "ignore" },
  );
  const chromeStartup = once(chrome, "spawn");
  await chromeStartup;
  await ready(`${debuggerOrigin}/json/version`, chrome);
  const smoke = spawn(process.execPath, ["tests/browser/shopping.mjs"], {
    env: {
      ...process.env,
      BROWSER_TEST_ORIGIN: origin,
      CHROME_DEBUG_ORIGIN: debuggerOrigin,
      ...(deliveryFixtures
        ? { BROWSER_DELIVERY_FIXTURES: JSON.stringify(deliveryFixtures) }
        : {}),
    },
    stdio: "inherit",
  });
  const [exitCode] = await once(smoke, "exit");
  if (exitCode === 0 && phase6) {
    const verification = new PrismaClient({ datasourceUrl: database });
    try {
      const adminSessions = await verification.webSession.count({
        where: { user: { email: "admin@example.test" } },
      });
      if (adminSessions !== 0)
        throw new Error(
          "Browser logout did not revoke the administrator session.",
        );
    } finally {
      await verification.$disconnect();
    }
  }
  process.exitCode = exitCode ?? 1;
} finally {
  await Promise.all([stop(app), stop(chrome)]);
  await rm(profile, {
    recursive: true,
    force: true,
    maxRetries: 5,
    retryDelay: 100,
  });
}
