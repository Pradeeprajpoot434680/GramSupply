import { mkdtemp, readFile, rm, stat, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { Readable } from "node:stream";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { decryptBuffer, encrypt } from "../scripts/backup/archive";
import { databaseTarget } from "../scripts/backup/local-target";

let directory: string;
beforeEach(async () => {
  directory = await mkdtemp(join(tmpdir(), "gramsupply-recovery-test-"));
  vi.stubEnv("BACKUP_KEY_HEX", "1".repeat(64));
  vi.stubEnv("APP_ENV", "development");
  vi.stubEnv("VERCEL", undefined);
});
afterEach(async () => {
  vi.unstubAllEnvs();
  await rm(directory, { recursive: true, force: true });
});

it.each(["fictional archive", ""])(
  "authenticates archive data %j and restricts file permissions",
  async (plain) => {
    const file = join(directory, "artifact.enc");
    const bytes = Buffer.from(plain);
    const digest = await encrypt(
      Readable.from([bytes]),
      file,
      "fixture/artifact",
    );
    expect(await decryptBuffer(file, "fixture/artifact", 100)).toEqual({
      data: bytes,
      ...digest,
    });
    expect((await stat(file)).mode & 0o777).toBe(0o600);
    await expect(
      encrypt(Readable.from([bytes]), file, "fixture/artifact"),
    ).rejects.toMatchObject({ code: "EEXIST" });
  },
);

it("rejects tampering, truncation, wrong keys, swapped context, and oversized plaintext", async () => {
  const file = join(directory, "artifact.enc");
  const context = "fixture/artifact";
  await encrypt(Readable.from(["fixture"]), file, context);
  await expect(decryptBuffer(file, "other/artifact", 100)).rejects.toThrow();
  await expect(decryptBuffer(file, context, 1)).rejects.toThrow("size limit");
  vi.stubEnv("BACKUP_KEY_HEX", "2".repeat(64));
  await expect(decryptBuffer(file, context, 100)).rejects.toThrow();
  vi.stubEnv("BACKUP_KEY_HEX", "1".repeat(64));
  const bytes = await readFile(file);
  bytes[12] ^= 1;
  await writeFile(file, bytes);
  await expect(decryptBuffer(file, context, 100)).rejects.toThrow();
  await writeFile(file, bytes.subarray(0, 20));
  await expect(decryptBuffer(file, context, 100)).rejects.toThrow(
    "Invalid encrypted archive",
  );
});

it("requires a separate loopback restore database and refuses hosted execution", () => {
  const url = "postgresql://fixture:fixture@127.0.0.1:55433";
  expect(databaseTarget(url + "/gramsupply_restore_drill", true).name).toBe(
    "gramsupply_restore_drill",
  );
  expect(() => databaseTarget(url + "/gramsupply", true)).toThrow();
  expect(() =>
    databaseTarget(
      url + "/gramsupply_restore_drill?host=remote.example.test",
      true,
    ),
  ).toThrow();
  expect(() =>
    databaseTarget(
      url.replace("127.0.0.1", "remote.example.test") +
        "/gramsupply_restore_drill",
      true,
    ),
  ).toThrow();
  vi.stubEnv("APP_ENV", "staging");
  expect(() =>
    databaseTarget(url + "/gramsupply_restore_drill", true),
  ).toThrow();
});
