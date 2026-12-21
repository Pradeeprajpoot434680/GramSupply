import "dotenv/config";
import { randomBytes } from "node:crypto";
import {
  lstat,
  mkdir,
  mkdtemp,
  readdir,
  rename,
  rm,
  writeFile,
} from "node:fs/promises";
import { join, resolve } from "node:path";
import { Readable } from "node:stream";
import { Prisma } from "@prisma/client";
import { isLocalApplication } from "@/config/environment";
import {
  aad,
  assertDigest,
  bundleId,
  loadManifest,
  type Manifest,
  objectName,
} from "./manifest";
import { decrypt, encrypt, privateFile } from "./archive";
import { connect, databaseTarget, pg } from "./local-target";
import { readSourceObjects, references } from "./objects";
import { targetObjects } from "../restore/objects";
import { recoveryCounts, verifyRecoveredDatabase } from "../restore/verify";

async function privateRoot() {
  const root = resolve(process.env.BACKUP_DIR ?? ".backups");
  await mkdir(root, { mode: 0o700, recursive: true });
  const info = await lstat(root);
  if (!info.isDirectory() || (info.mode & 0o077) !== 0)
    throw new Error(
      "Backup directory must be private and cannot be a symlink.",
    );
  return root;
}

async function create(root: string, kind: "all" | "database" | "storage") {
  const startedAt = new Date();
  const id = `backup-${startedAt.getTime()}-${randomBytes(6).toString("hex")}`;
  const target = databaseTarget(process.env.BACKUP_DATABASE_URL);
  const tmp = await mkdtemp(join(root, ".partial-"));
  const db = connect(target);
  let published = false;
  try {
    const { database, databaseCounts, keys } = await db.$transaction(
      async (tx) => {
        await tx.$executeRaw`SET TRANSACTION READ ONLY`;
        const [state] = await tx.$queryRaw<
          { name: string; snapshot: string }[]
        >`
        SELECT current_database() AS name, pg_export_snapshot() AS snapshot`;
        if (state.name !== target.name)
          throw new Error(
            "Backup database identity differs from configuration.",
          );
        const keys = kind === "database" ? null : await references(tx);
        if (kind === "storage")
          return { database: null, databaseCounts: null, keys };
        const databaseCounts = await recoveryCounts(tx);
        const name = "database.enc";
        const { child, completion } = pg(
          "pg_dump",
          [
            "--format=custom",
            "--lock-wait-timeout=5s",
            `--snapshot=${state.snapshot}`,
          ],
          target,
        );
        try {
          const [database] = await Promise.all([
            encrypt(child.stdout, join(tmp, name), aad(id, name)),
            completion,
          ]);
          return { database, databaseCounts, keys };
        } finally {
          if (child.exitCode === null && child.signalCode === null)
            child.kill();
          await completion.catch(() => {});
        }
      },
      {
        isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
        timeout: 300_000,
      },
    );
    const objects = keys ? await readSourceObjects(tmp, id, keys) : null;
    const manifest: Manifest = {
      version: 1,
      id,
      capturedAt: startedAt.toISOString(),
      database,
      databaseCounts,
      objects,
      sourceStorageBucket: objects
        ? (process.env.LOCAL_STORAGE_BUCKET ?? "gramsupply-images")
        : null,
    };
    await encrypt(
      Readable.from([Buffer.from(JSON.stringify(manifest))]),
      join(tmp, "manifest.enc"),
      aad(id, "manifest.enc"),
    );
    await verifyArchive(tmp, manifest);
    await rename(tmp, join(root, id));
    published = true;
    console.log(
      JSON.stringify({
        operation: "backup_verified",
        id,
        kind,
        objectCount: objects?.length ?? null,
        durationMs: Date.now() - startedAt.getTime(),
      }),
    );
  } finally {
    await db.$disconnect();
    if (!published) await rm(tmp, { recursive: true, force: true });
  }
}

async function verifyArchive(directory: string, manifest: Manifest) {
  if (manifest.database)
    assertDigest(
      await decrypt(
        join(directory, "database.enc"),
        aad(manifest.id, "database.enc"),
      ),
      manifest.database,
    );
  for (const [index, entry] of (manifest.objects ?? []).entries()) {
    const name = objectName(index);
    assertDigest(
      await decrypt(join(directory, name), aad(manifest.id, name)),
      entry,
    );
  }
}

async function restoreDatabase(
  root: string,
  directory: string,
  manifest: Manifest,
) {
  if (!manifest.database)
    throw new Error("Archive does not contain a database.");
  const target = databaseTarget(process.env.RESTORE_DATABASE_URL, true);
  const db = connect(target);
  try {
    const [state] = await db.$queryRaw<{ name: string; occupied: boolean }[]>`
      SELECT current_database() AS name, EXISTS (
        SELECT 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_namespace n ON n.oid=c.relnamespace
        WHERE n.nspname='public' AND c.relkind IN ('r','p','v','m','f')
      ) AS occupied`;
    if (state.name !== target.name || state.occupied)
      throw new Error("Restore requires a newly created empty database.");
  } finally {
    await db.$disconnect();
  }
  const tmp = await mkdtemp(join(root, ".restore-"));
  const dump = join(tmp, "database.dump");
  try {
    assertDigest(
      await decrypt(
        join(directory, "database.enc"),
        aad(manifest.id, "database.enc"),
        privateFile(dump),
      ),
      manifest.database,
    );
    const inspect = pg("pg_restore", ["--list", dump]);
    inspect.child.stdout.resume();
    await inspect.completion;
    const run = pg(
      "pg_restore",
      [
        "--no-owner",
        "--exit-on-error",
        "--single-transaction",
        "--dbname",
        target.name,
        dump,
      ],
      target,
    );
    run.child.stdout.resume();
    await run.completion;
  } finally {
    await rm(tmp, { recursive: true, force: true });
  }
}

async function main() {
  if (!isLocalApplication())
    throw new Error(
      "This recovery adapter is restricted to development environments.",
    );
  const [
    action,
    id,
    confirm,
    confirmationTarget,
    bucketFlag,
    confirmationBucket,
  ] = process.argv.slice(2);
  const root = await privateRoot();
  if (
    action === "backup:all" ||
    action === "backup:database" ||
    action === "backup:storage"
  ) {
    if (id !== "--consistent-window" || confirm)
      throw new Error(
        "Confirm an authorized consistent window with --consistent-window.",
      );
    return create(root, action.split(":")[1] as "all" | "database" | "storage");
  }
  if (action === "backup:list" || action === "backup:retention") {
    if (id)
      throw new Error(
        "Listing and retention reporting take no target and change no files.",
      );
    const names = (await readdir(root))
      .filter((name) => bundleId.safeParse(name).success)
      .sort()
      .reverse();
    const cutoff = Date.now() - 30 * 86_400_000;
    const retainedKinds = new Set<string>();
    for (const [index, name] of names.entries()) {
      const { manifest } = await loadManifest(root, name);
      const kind = manifest.database
        ? manifest.objects
          ? "combined"
          : "database"
        : "storage";
      const protect = index < 2 || !retainedKinds.has(kind);
      retainedKinds.add(kind);
      console.log(
        JSON.stringify({
          id: name,
          capturedAt: manifest.capturedAt,
          database: !!manifest.database,
          objects: manifest.objects?.length ?? null,
          ...(action === "backup:retention" && {
            candidateForReview:
              !protect && Date.parse(manifest.capturedAt) < cutoff,
          }),
        }),
      );
    }
    return;
  }
  if (
    ![
      "backup:verify",
      "restore:database",
      "restore:storage",
      "restore:verify",
      "recovery:drill",
    ].includes(action ?? "")
  )
    throw new Error("Choose a supported backup or recovery command.");
  const { directory, manifest } = await loadManifest(root, id);
  await verifyArchive(directory, manifest);
  if (action === "backup:verify") {
    console.log(
      JSON.stringify({
        operation: "archive_verified",
        id,
        database: !!manifest.database,
        objects: manifest.objects?.length ?? null,
      }),
    );
    return;
  }
  const target =
    action === "restore:storage"
      ? process.env.RESTORE_STORAGE_BUCKET
      : databaseTarget(process.env.RESTORE_DATABASE_URL, true).name;
  if (
    action !== "restore:verify" &&
    (confirm !== "--confirm-target" || !target || confirmationTarget !== target)
  )
    throw new Error(
      "Confirm the exact alternate target using --confirm-target TARGET.",
    );
  if (
    action === "recovery:drill" &&
    (!manifest.objects ||
      bucketFlag !== "--confirm-bucket" ||
      !confirmationBucket ||
      confirmationBucket !== process.env.RESTORE_STORAGE_BUCKET)
  )
    throw new Error(
      "Confirm the exact recovery bucket using --confirm-bucket BUCKET.",
    );
  if (action === "restore:database" || action === "recovery:drill")
    await restoreDatabase(root, directory, manifest);
  if (action === "restore:storage" || action === "recovery:drill")
    await targetObjects(directory, manifest);
  if (action === "restore:verify" || action === "recovery:drill") {
    const verification = await verifyRecoveredDatabase(
      databaseTarget(process.env.RESTORE_DATABASE_URL, true),
      manifest,
    );
    const objects = manifest.objects
      ? await targetObjects(directory, manifest, true)
      : null;
    const report = {
      operation: "recovery_verified",
      id,
      verification,
      objects,
      verifiedAt: new Date().toISOString(),
    };
    await writeFile(
      join(root, `verified-${id}.json`),
      JSON.stringify(report, null, 2) + "\n",
      { mode: 0o600 },
    );
    console.log(JSON.stringify(report));
  } else {
    console.log(JSON.stringify({ operation: action, id, completed: true }));
  }
}
void main().catch(() => {
  console.error(
    "Backup or recovery command failed. Check the explicit target, key, archive, client tools and provider access.",
  );
  process.exitCode = 1;
});
