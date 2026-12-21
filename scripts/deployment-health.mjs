import { mkdirSync, writeFileSync } from "node:fs";

const mode = process.argv[2] ?? "local";
const passive = process.argv.includes("--passive");
const origin = new URL(
  process.env.VERIFICATION_ORIGIN ?? "http://127.0.0.1:3001",
);
const loopback = ["127.0.0.1", "localhost", "[::1]"].includes(origin.hostname);
if (
  origin.pathname !== "/" ||
  origin.search ||
  origin.hash ||
  origin.username ||
  origin.password
)
  throw new Error("Supply a plain verification origin.");
if (
  (mode === "local" && (!loopback || origin.protocol !== "http:")) ||
  (["staging", "production"].includes(mode) &&
    (origin.protocol !== "https:" ||
      origin.hostname !== process.env.APPROVED_VERIFICATION_HOST)) ||
  !["local", "staging", "production"].includes(mode) ||
  (passive && mode !== "local")
)
  throw new Error("Verification target is outside the approved scope.");

const checks = [];
const probe = (path, headers) =>
  fetch(new URL(path, origin), {
    headers,
    redirect: "manual",
    signal: AbortSignal.timeout(5000),
    cache: "no-store",
  });
async function verify(name, test) {
  try {
    checks.push({ name, passed: Boolean(await test()) });
  } catch {
    checks.push({ name, passed: false });
  }
}
await verify("liveness", async () => (await probe("/api/health")).ok);
await verify("readiness", async () => {
  const response = await probe("/api/health/ready");
  return response.ok && (await response.json()).status === "READY";
});
await verify(
  "authenticated API boundary",
  async () => (await probe("/api/orders/mine")).status === 401,
);
await verify("administrator boundary", async () => {
  const response = await probe("/admin");
  const location = response.headers.get("location");
  return (
    [302, 303, 307, 308].includes(response.status) &&
    location &&
    new URL(location, origin).pathname === "/login"
  );
});
if (passive || mode !== "local") {
  await verify("browser security headers", async () => {
    const response = await probe("/");
    return (
      response.ok &&
      response.headers.get("x-content-type-options") === "nosniff" &&
      response.headers.has("content-security-policy") &&
      response.headers.get("x-frame-options") === "DENY"
    );
  });
  await verify(
    "disabled observability route",
    async () => (await probe("/api/metrics")).status === 404,
  );
  await verify(
    "no permissive cross-origin customer responses",
    async () =>
      !(
        await probe("/api/orders/mine", {
          Origin: "https://fixture.example.test",
        })
      ).headers.has("access-control-allow-origin"),
  );
}
mkdirSync(".artifacts", { recursive: true });
writeFileSync(
  ".artifacts/deployment-health.json",
  JSON.stringify({ mode, checks }, null, 2) + "\n",
);
for (const { name, passed } of checks)
  console.log(`[${passed ? "PASS" : "FAIL"}] ${name}`);
if (checks.some(({ passed }) => !passed)) process.exitCode = 1;
