import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";
import { createReadStream, createWriteStream } from "node:fs";
import { open, stat } from "node:fs/promises";
import { pipeline } from "node:stream/promises";
import { Readable, Transform, Writable } from "node:stream";

const nonceSize = 12;
const tagSize = 16;

function key() {
  const value = process.env.BACKUP_KEY_HEX;
  if (!value || !/^[a-fA-F0-9]{64}$/.test(value))
    throw new Error("Configure a separately stored 32-byte BACKUP_KEY_HEX.");
  return Buffer.from(value, "hex");
}

function meter() {
  const hash = createHash("sha256");
  let bytes = 0;
  const stream = new Transform({
    transform(chunk: Buffer, _, done) {
      bytes += chunk.length;
      hash.update(chunk);
      done(null, chunk);
    },
  });
  return { stream, result: () => ({ bytes, sha256: hash.digest("hex") }) };
}

export async function encrypt(input: Readable, path: string, context: string) {
  const iv = randomBytes(nonceSize);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  cipher.setAAD(Buffer.from(context));
  const measurement = meter();
  const file = await open(path, "wx", 0o600);
  try {
    await file.writeFile(iv);
  } finally {
    await file.close();
  }
  await pipeline(
    input,
    measurement.stream,
    cipher,
    createWriteStream(path, { flags: "a" }),
  );
  const tail = await open(path, "a");
  try {
    await tail.writeFile(cipher.getAuthTag());
    await tail.sync();
  } finally {
    await tail.close();
  }
  return measurement.result();
}

export async function decrypt(
  path: string,
  context: string,
  output?: Writable,
) {
  const { size } = await stat(path);
  if (size < nonceSize + tagSize) throw new Error("Invalid encrypted archive.");
  const file = await open(path, "r");
  const iv = Buffer.alloc(nonceSize);
  const tag = Buffer.alloc(tagSize);
  try {
    if (
      (await file.read(iv, 0, nonceSize, 0)).bytesRead !== nonceSize ||
      (await file.read(tag, 0, tagSize, size - tagSize)).bytesRead !== tagSize
    )
      throw new Error("Invalid encrypted archive.");
  } finally {
    await file.close();
  }
  const decipher = createDecipheriv("aes-256-gcm", key(), iv);
  decipher.setAAD(Buffer.from(context));
  decipher.setAuthTag(tag);
  const measurement = meter();
  const sink =
    output ??
    new Writable({
      write(_chunk, _encoding, done) {
        done();
      },
    });
  await pipeline(
    size === nonceSize + tagSize
      ? Readable.from([])
      : createReadStream(path, { start: nonceSize, end: size - tagSize - 1 }),
    decipher,
    measurement.stream,
    sink,
  );
  return measurement.result();
}

export function privateFile(path: string) {
  return createWriteStream(path, { flags: "wx", mode: 0o600 });
}

export async function decryptBuffer(
  path: string,
  context: string,
  maxBytes: number,
) {
  const chunks: Buffer[] = [];
  let size = 0;
  const result = await decrypt(
    path,
    context,
    new Writable({
      write(chunk: Buffer, _encoding, done) {
        size += chunk.length;
        if (size > maxBytes)
          return done(new Error("Archive item exceeds its size limit."));
        chunks.push(chunk);
        done();
      },
    }),
  );
  return { data: Buffer.concat(chunks, size), ...result };
}
