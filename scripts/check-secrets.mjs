import { execFileSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";

const tracked = execFileSync("git", ["ls-files", "-z"], { encoding: "utf8" })
  .split("\0")
  .filter(Boolean);
const envTemplates = new Set([
  ".env.example",
  ".env.development.example",
  ".env.staging.example",
  ".env.production.example",
]);
const signatures = [
  /-----BEGIN (?:OPENSSH |RSA |EC |DSA )?PRIVATE KEY-----/,
  /\bgh[pousr]_[A-Za-z0-9]{36,}\b/,
  /\bgithub_pat_[A-Za-z0-9_]{40,}\b/,
  /\brzp_live_[A-Za-z0-9]{12,}\b/,
  /\bAKIA[A-Z0-9]{16}\b/,
];
for (const path of tracked) {
  if (
    path === "scripts/check-secrets.mjs" ||
    !statSync(path, { throwIfNoEntry: false })?.isFile()
  )
    continue;
  if (
    (/(^|\/)\.env(?:\.|$)/.test(path) &&
      !envTemplates.has(path.split("/").at(-1))) ||
    signatures.some((pattern) => pattern.test(readFileSync(path, "utf8")))
  ) {
    console.error(`Potential secret in tracked file ${path}`);
    process.exitCode = 1;
  }
}
