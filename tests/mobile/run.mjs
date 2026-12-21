import "dotenv/config";
import { PrismaClient } from "@prisma/client";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { createServer } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";

const database = process.env.MOBILE_TEST_DATABASE_URL;
const parsed = database ? new URL(database) : null;
if (
  !parsed ||
  parsed.hostname !== "127.0.0.1" ||
  !/^\/gramsupply_mobile_(?:browser|check_[0-9]+)$/.test(parsed.pathname) ||
  database === process.env.DATABASE_URL ||
  database === process.env.DIRECT_URL
) {
  throw new Error(
    "Use a separate seeded loopback database named gramsupply_mobile_browser.",
  );
}

// The journey follows one named courier across two deliveries. Dispatch
// rotates equally eligible couriers, so isolate that fixture in this database.
const db = new PrismaClient({ datasourceUrl: database });
try {
  await db.deliveryPersonProfile.updateMany({
    where: {
      availabilityStatus: "AVAILABLE",
      user: { email: { not: "delivery@example.test" } },
    },
    data: { availabilityStatus: "OFFLINE" },
  });
} finally {
  await db.$disconnect();
}

const server = createServer().listen(0, "127.0.0.1");
await once(server, "listening");
const port = server.address().port;
await new Promise((resolve, reject) =>
  server.close((error) => (error ? reject(error) : resolve())),
);
const origin = `http://127.0.0.1:${port}`;
const app = spawn(
  process.execPath,
  [
    "node_modules/next/dist/bin/next",
    "start",
    "--hostname",
    "127.0.0.1",
    "--port",
    String(port),
  ],
  {
    env: {
      ...process.env,
      APP_ENV: "development",
      DATABASE_URL: database,
      DIRECT_URL: database,
      NEXTAUTH_URL: origin,
      PAYMENT_PROVIDER: "simulator",
      ENABLE_CASH_ON_DELIVERY: "true",
      EMAIL_PROVIDER: "smtp",
      EMAIL_FROM: "no-reply@gramsupply.test",
      SMTP_HOST: "127.0.0.1",
      SMTP_PORT: "1025",
      SMTP_USER: "",
      SMTP_PASSWORD: "",
    },
    stdio: "inherit",
  },
);
const closed = once(app, "close");
try {
  let ready = false;
  for (let attempt = 0; attempt < 50 && !ready; attempt++) {
    if (app.exitCode !== null) break;
    ready = await fetch(origin + "/api/health/ready", {
      signal: AbortSignal.timeout(1000),
    })
      .then((response) => response.ok)
      .catch(() => false);
    if (!ready) await sleep(250);
  }
  if (!ready) throw new Error("The isolated mobile test server is not ready.");
  const smoke = spawn(process.execPath, ["tests/mobile/smoke.mjs"], {
    env: { ...process.env, MOBILE_SMOKE_ORIGIN: origin },
    stdio: "inherit",
  });
  const [code] = await once(smoke, "exit");
  process.exitCode = code ?? 1;
} finally {
  if (app.exitCode === null) app.kill();
  await closed;
}
