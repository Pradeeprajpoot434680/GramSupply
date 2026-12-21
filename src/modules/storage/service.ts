import { claimJobs, failJob, finishStorage } from "@/modules/operations/queue";
import { commitStorageUpload, queueStorageDeletion } from "./intents";
import { providerConfiguration } from "@/config/environment";
import { supabaseStorage, supabaseRequest, signedStorageUrl } from "./supabase";
import { operationalLog } from "@/modules/operations/log";
import { rateLimit } from "@/lib/rate-limit";
import { localStorageEnabled, localStorageRequest } from "./local";
import { marketplaceImageAllowed } from "@/modules/marketplace/service";
import { randomUUID } from "node:crypto";
import type { Prisma } from "@prisma/client";
import sharp from "sharp";
import { db } from "@/lib/db";
import { AppError } from "@/lib/errors";
import { idSchema, invalid, missing, optionalText } from "@/lib/trade";
import { assertRole } from "@/modules/users/policy";
import { type Actor, withActor } from "@/modules/users/repository";
import { ownedStore } from "@/modules/stores/repository";
import { activeCategoryIds } from "@/modules/catalog/repository";
import { assertStoreWritable } from "@/modules/store-products/service";
import { z } from "zod";

const imageKinds = [
  "profile",
  "store-logo",
  "store-cover",
  "product",
  "product-request",
  "category",
  "brand",
] as const;
type ImageKind = (typeof imageKinds)[number];
const imageKind = z.enum(imageKinds);
const sellerKinds = new Set<ImageKind>([
  "store-logo",
  "store-cover",
  "product-request",
]);
export const uploadsEnabled = () => {
  const provider = providerConfiguration().STORAGE_PROVIDER;
  return provider === "local"
    ? localStorageEnabled()
    : provider === "supabase" && !!supabaseStorage();
};
export function imageLimit() {
  const limit = Number(process.env.TRADE_IMAGE_MAX_BYTES || 2_097_152);
  return Number.isInteger(limit) && limit >= 1024 && limit <= 2_097_152
    ? limit
    : 2_097_152;
}
export async function requestStorage(
  method: "GET" | "POST" | "DELETE",
  path: string,
  body?: Uint8Array,
) {
  const provider = providerConfiguration().STORAGE_PROVIDER;
  if (provider === "local") return localStorageRequest(method, path, body);
  if (provider === "supabase") return supabaseRequest(method, path, body);
  throw new AppError("FORBIDDEN", "Object storage is not configured.");
}
async function deleteUnreferencedObject(path: string) {
  const [state] = await db.$queryRaw<{ referenced: boolean }[]>`
    SELECT EXISTS(SELECT 1 FROM "TradeImage" WHERE "storagePath"=${path})
      OR EXISTS(SELECT 1 FROM "MasterProductImage" WHERE "storagePath"=${path})
      OR EXISTS(SELECT 1 FROM "DeliveryProof" WHERE "storageReference"=${path})
      OR EXISTS(SELECT 1 FROM "SupportMessage" WHERE "attachmentReference"=${path}) AS referenced`;
  if (!state.referenced) await requestStorage("DELETE", path);
}

export async function stageStorageUpload(path: string, bytes: Uint8Array) {
  await db.$executeRaw`
    INSERT INTO "StorageDeletion" (path, "availableAt")
    VALUES (${path}, NOW() + INTERVAL '5 minutes')`;
  return requestStorage("POST", path, bytes);
}

export async function cleanup(path: string) {
  try {
    await db.storageDeletion.upsert({
      where: { path },
      create: { path },
      update: {},
    });
    await db.storageDeletion.updateMany({
      where: { path, attempts: 0, leaseUntil: null, deadAt: null },
      data: { availableAt: new Date() },
    });
    await processStorageDeletions(path);
  } catch {
    operationalLog("warn", "object_cleanup_pending");
  }
}

export async function processStorageDeletions(onlyPath?: string) {
  const rows = await claimJobs("storage", onlyPath);
  let processed = 0,
    failed = 0;
  await Promise.all(
    rows.map(async (row) => {
      try {
        await deleteUnreferencedObject(row.key);
        processed += await finishStorage(row);
      } catch {
        failed += await failJob("storage", row, "STORAGE_UNAVAILABLE");
      }
    }),
  );
  return { processed, failed };
}

export async function validateImage(file: File) {
  if (!file.size || file.size > imageLimit())
    invalid("Choose an image within the configured size limit.");
  try {
    const source = sharp(Buffer.from(await file.arrayBuffer()), {
      limitInputPixels: 16_000_000,
      failOn: "error",
    });
    const { format, width, height, pages } = await source.metadata();
    if (
      !format ||
      !["jpeg", "png", "webp"].includes(format) ||
      !width ||
      !height ||
      width < 32 ||
      height < 32 ||
      width > 4096 ||
      height > 4096 ||
      (pages ?? 1) > 1
    )
      invalid(
        "Choose a single JPEG, PNG or WebP image from 32 to 4096 pixels on each side.",
      );
    return await source
      .rotate()
      .resize({
        width: 1600,
        height: 1600,
        fit: "inside",
        withoutEnlargement: true,
      })
      .webp({ quality: 82 })
      .toBuffer();
  } catch (error) {
    if (error instanceof AppError) throw error;
    return invalid("The file is not a readable JPEG, PNG or WebP image.");
  }
}
async function checkResource(
  tx: Prisma.TransactionClient,
  actor: Actor,
  kind: ImageKind,
  id: string,
  write: boolean,
) {
  if (kind === "profile") {
    if (actor.id !== id) missing("Profile image");
    return;
  }
  if (!write && actor.role === "SHOPKEEPER") {
    if (!(await marketplaceImageAllowed(actor.id, kind, id))) missing("Image");
    return;
  }
  if (kind === "store-logo" || kind === "store-cover") {
    if (actor.role === "ADMIN" && !write) {
      if (!(await tx.store.findUnique({ where: { id }, select: { id: true } })))
        missing("Store");
      return;
    }
    assertRole(actor.role, ["WHOLESALER"]);
    const store = await ownedStore(actor.id, id, tx, write);
    if (write) assertStoreWritable(store);
  } else if (kind === "product-request") {
    assertRole(actor.role, write ? ["WHOLESALER"] : ["ADMIN", "WHOLESALER"]);
    if (write)
      await tx.$queryRaw`SELECT id FROM "ProductRequest" WHERE id = ${id}::uuid FOR UPDATE`;
    const request =
      (await tx.productRequest.findUnique({
        where: {
          id,
          ...(actor.role === "ADMIN" ? {} : { requestedBy: actor.id }),
        },
        select: { status: true, storeId: true },
      })) ?? missing("Product request");
    if (write) {
      if (request.status !== "PENDING")
        invalid("Only pending requests can be changed.");
      assertStoreWritable(
        await ownedStore(actor.id, request.storeId, tx, true),
      );
    }
  } else {
    assertRole(actor.role, write ? ["ADMIN"] : ["ADMIN", "WHOLESALER"]);
    if (!write && actor.role === "WHOLESALER") {
      const active = await activeCategoryIds(tx);
      if (
        kind === "product" &&
        !(await tx.masterProduct.findUnique({
          where: {
            id,
            OR: [
              {
                isActive: true,
                categoryId: { in: active },
                AND: [
                  { OR: [{ brandId: null }, { brand: { isActive: true } }] },
                ],
              },
              { listings: { some: { store: { ownerId: actor.id } } } },
            ],
          },
          select: { id: true },
        }))
      )
        missing("Product");
      if (kind === "category" && !active.includes(id)) missing("Category");
      if (
        kind === "brand" &&
        !(await tx.brand.findUnique({
          where: { id, isActive: true },
          select: { id: true },
        }))
      )
        missing("Brand");
    }
    if (
      write &&
      kind === "product" &&
      !(await tx.masterProduct.findUnique({
        where: { id },
        select: { id: true },
      }))
    )
      missing("Product");
    if (
      write &&
      kind === "category" &&
      !(await tx.category.findUnique({ where: { id }, select: { id: true } }))
    )
      missing("Category");
    if (
      write &&
      kind === "brand" &&
      !(await tx.brand.findUnique({ where: { id }, select: { id: true } }))
    )
      missing("Brand");
  }
}
function singleImage(
  tx: Prisma.TransactionClient,
  kind: ImageKind,
  id: string,
  url: string | null,
) {
  switch (kind) {
    case "store-logo":
      return tx.store.update({
        where: { id },
        data: { logoUrl: url },
        select: { id: true },
      });
    case "store-cover":
      return tx.store.update({
        where: { id },
        data: { coverImageUrl: url },
        select: { id: true },
      });
    case "product-request":
      return tx.productRequest.update({
        where: { id },
        data: { imageUrl: url },
        select: { id: true },
      });
    case "category":
      return tx.category.update({
        where: { id },
        data: { imageUrl: url },
        select: { id: true },
      });
    case "brand":
      return tx.brand.update({
        where: { id },
        data: { logoUrl: url },
        select: { id: true },
      });
    default:
      throw new Error("Use the product gallery operation.");
  }
}
export async function uploadTradeImage(
  actor: Actor,
  rawKind: unknown,
  rawId: unknown,
  file: File,
  rawAlt: unknown,
) {
  const kind = imageKind.parse(rawKind);
  const resourceId = idSchema.parse(rawId);
  const altText = optionalText(200).parse(rawAlt);
  if (kind !== "profile")
    assertRole(actor.role, sellerKinds.has(kind) ? ["WHOLESALER"] : ["ADMIN"]);
  await checkResource(db, actor, kind, resourceId, false);
  if (!uploadsEnabled())
    invalid("Image uploads are disabled until object storage is configured.");
  await rateLimit("storage.upload", actor.id, 30, 3600);
  const bytes = await validateImage(file);
  const id = randomUUID();
  const storagePath = `${kind}/${resourceId}/${id}.webp`;
  const imageUrl = `/api/trade-images/${id}`;
  await stageStorageUpload(storagePath, bytes);
  let replaced: string[];
  try {
    replaced = await withActor(actor, async (tx) => {
      await checkResource(tx, actor, kind, resourceId, true);
      if (kind === "product") {
        await tx.$queryRaw`SELECT id FROM "MasterProduct" WHERE id = ${resourceId}::uuid FOR UPDATE`;
        const count = await tx.masterProductImage.count({
          where: { productId: resourceId },
        });
        if (count >= 8) invalid("A product can have up to eight images.");
        const last = await tx.masterProductImage.aggregate({
          where: { productId: resourceId },
          _max: { displayOrder: true },
        });
        await tx.masterProductImage.create({
          data: {
            productId: resourceId,
            storagePath,
            imageUrl,
            altText,
            isPrimary: count === 0,
            displayOrder: (last._max.displayOrder ?? -1) + 1,
          },
        });
      } else if (kind !== "profile")
        await singleImage(tx, kind, resourceId, imageUrl);
      const previous =
        kind === "product"
          ? []
          : await tx.tradeImage.findMany({ where: { kind, resourceId } });
      if (previous.length)
        await tx.tradeImage.deleteMany({
          where: { id: { in: previous.map((item) => item.id) } },
        });
      await tx.tradeImage.create({
        data: { id, kind, resourceId, storagePath },
      });
      await commitStorageUpload(tx, storagePath);
      const paths = previous.map((item) => item.storagePath);
      await queueStorageDeletion(tx, paths);
      return paths;
    });
  } catch (error) {
    await cleanup(storagePath);
    throw error;
  }
  await Promise.all(replaced.map(cleanup));
}
export async function manageTradeImage(
  actor: Actor,
  rawId: unknown,
  operation: "remove" | "primary",
) {
  const id = idSchema.parse(rawId);
  const removed = await withActor(actor, async (tx) => {
    const image =
      (await tx.tradeImage.findUnique({ where: { id } })) ?? missing("Image");
    const kind = imageKind.parse(image.kind);
    await checkResource(tx, actor, kind, image.resourceId, true);
    if (operation === "primary" && kind !== "product")
      invalid("Only product images have a primary image.");
    if (kind === "product") {
      await tx.$queryRaw`SELECT id FROM "MasterProduct" WHERE id = ${image.resourceId}::uuid FOR UPDATE`;
      const current =
        (await tx.masterProductImage.findUnique({
          where: { storagePath: image.storagePath },
        })) ?? missing("Image");
      if (operation === "primary") {
        await tx.masterProductImage.updateMany({
          where: { productId: image.resourceId, isPrimary: true },
          data: { isPrimary: false },
        });
        await tx.masterProductImage.update({
          where: { id: current.id },
          data: { isPrimary: true },
        });
        return null;
      }
      await tx.masterProductImage.delete({ where: { id: current.id } });
      if (current.isPrimary) {
        const next = await tx.masterProductImage.findFirst({
          where: { productId: image.resourceId },
          orderBy: { displayOrder: "asc" },
        });
        if (next)
          await tx.masterProductImage.update({
            where: { id: next.id },
            data: { isPrimary: true },
          });
      }
    } else {
      // A concurrent replace may have removed this image while its resource lock was pending.
      if (!(await tx.tradeImage.findUnique({ where: { id } })))
        missing("Image");
      if (kind !== "profile")
        await singleImage(tx, kind, image.resourceId, null);
    }
    await tx.tradeImage.delete({ where: { id } });
    await queueStorageDeletion(tx, [image.storagePath]);
    return image.storagePath;
  });
  if (removed) await cleanup(removed);
}
async function authorizedTradeImage(actor: Actor, rawId: unknown) {
  const image =
    (await db.tradeImage.findUnique({
      where: { id: idSchema.parse(rawId) },
    })) ?? missing("Image");
  await checkResource(
    db,
    actor,
    imageKind.parse(image.kind),
    image.resourceId,
    false,
  );
  return image;
}

export async function readTradeImage(actor: Actor, rawId: unknown) {
  return requestStorage(
    "GET",
    (await authorizedTradeImage(actor, rawId)).storagePath,
  );
}

export async function signedPublicTradeImage(actor: Actor, rawId: unknown) {
  const image = await authorizedTradeImage(actor, rawId);
  if (
    !["product", "category", "brand", "store-logo", "store-cover"].includes(
      image.kind,
    )
  )
    missing("Public image");
  return signedStorageUrl(image.storagePath);
}

export async function profileImage(userId: string) {
  const image = await db.tradeImage.findFirst({
    where: { kind: "profile", resourceId: userId },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    select: { id: true },
  });
  return image ? `/api/trade-images/${image.id}` : null;
}
