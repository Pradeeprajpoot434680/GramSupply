import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { expect, it } from "vitest";

const script = pathToFileURL(
  join(process.cwd(), "scripts/deployment-health.mjs"),
).href;

function runSmoke(host: string, injectFailure = false) {
  const cwd = mkdtempSync(join(tmpdir(), "gramsupply-smoke-test-"));
  try {
    const run = spawnSync(
      process.execPath,
      [
        "--input-type=module",
        "-e",
        `
      globalThis.fetch = async (url, options) => {
        if (url.hostname !== 'staging.example.test' || options.redirect !== 'manual')
          throw new Error('Unexpected verification request');
        if (url.pathname === '/admin')
          return new Response(null, { status: 307, headers: { location: '/login' } });
        if (url.pathname === '/api/orders/mine')
          return new Response(null, { status: 401 });
        if (url.pathname === '/api/metrics')
          return new Response(null, { status: 404 });
        if (url.pathname === '/api/health/ready')
          return Response.json({ status: 'READY' });
        if (url.pathname === '/')
          return new Response(null, { headers: ${JSON.stringify(
            injectFailure
              ? {}
              : {
                  "x-content-type-options": "nosniff",
                  "content-security-policy": "default-src 'self'",
                  "x-frame-options": "DENY",
                },
          )} });
        if (url.pathname === '/api/health') return new Response(null);
        throw new Error('Unexpected path');
      };
      process.argv[2] = 'staging';
      await import(${JSON.stringify(script)});
    `,
      ],
      {
        cwd,
        encoding: "utf8",
        env: {
          ...process.env,
          VERIFICATION_ORIGIN: "https://staging.example.test",
          APPROVED_VERIFICATION_HOST: host,
        },
      },
    );
    return {
      status: run.status,
      stderr: run.stderr,
      report:
        host === "staging.example.test"
          ? JSON.parse(
              readFileSync(
                join(cwd, ".artifacts/deployment-health.json"),
                "utf8",
              ),
            )
          : null,
    };
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
}

it("records hosted readiness, authorization, and browser security checks", () => {
  const result = runSmoke("staging.example.test");
  expect(result.status).toBe(0);
  expect(result.report.checks).toHaveLength(7);
  expect(
    result.report.checks.every((check: { passed: boolean }) => check.passed),
  ).toBe(true);
});

it("fails a hosted smoke check when browser security headers are missing", () => {
  const result = runSmoke("staging.example.test", true);
  expect(result.status).toBe(1);
  expect(result.report.checks).toContainEqual({
    name: "browser security headers",
    passed: false,
  });
});

it("rejects an unapproved hosted origin before probing it", () => {
  const result = runSmoke("other.example.test");
  expect(result.status).toBe(1);
  expect(result.stderr).toContain("outside the approved scope");
});
