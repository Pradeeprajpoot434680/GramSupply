"use server";

import { z } from "zod";
import { revalidatePath } from "next/cache";
import { requireAuth, requireRole } from "@/lib/authorization";
import { safeError } from "@/lib/errors";
import { invalid } from "@/lib/trade";
import { db } from "@/lib/db";
import {
  saveStore,
  setStoreStatus,
  reviewStore,
  verifyWholesaler,
} from "@/modules/stores/service";
import {
  saveBrand,
  saveCategory,
  saveProduct,
} from "@/modules/catalog/service";
import {
  createListing,
  editStoreListing,
  setListingStatus,
} from "@/modules/store-products/service";
import { changeStock } from "@/modules/inventory/service";
import {
  updateDefaultDeliveryCost,
  updateProductDeliveryCost,
} from "@/modules/delivery-pricing/service";
import {
  reviewRequest,
  submitRequest,
} from "@/modules/product-requests/service";
import { confirmImport, previewImport } from "@/modules/store-products/import";
import { manageTradeImage, uploadTradeImage } from "@/modules/storage/service";

const operations = z.enum([
  "store",
  "store-status",
  "listing",
  "listing-edit",
  "listing-status",
  "stock",
  "request",
  "notifications",
  "category",
  "brand",
  "product",
  "request-review",
  "wholesaler-verify",
  "store-review",
  "product-cost",
  "default-cost",
]);
type Operation = z.infer<typeof operations>;
function refreshTrade() {
  revalidatePath("/wholesaler", "layout");
  revalidatePath("/admin", "layout");
}
export async function tradeAction(
  raw: Operation,
  ids: string[],
  input: unknown,
) {
  try {
    const operation = operations.parse(raw);
    const admin = [
      "category",
      "brand",
      "product",
      "request-review",
      "wholesaler-verify",
      "store-review",
      "product-cost",
      "default-cost",
    ].includes(operation);
    const actor = await requireRole(admin ? "ADMIN" : "WHOLESALER");
    let id: string | undefined;
    let affected: number | undefined;
    switch (operation) {
      case "store":
        id = (await saveStore(actor, input, ids[0])).id;
        break;
      case "store-status":
        await setStoreStatus(actor, ids[0], input);
        break;
      case "listing":
        id = (await createListing(actor, ids[0], input)).id;
        break;
      case "listing-edit":
        await editStoreListing(actor, ids[0], ids[1], input);
        break;
      case "listing-status":
        await setListingStatus(actor, ids[0], ids[1], input);
        break;
      case "stock":
        await changeStock(actor, ids[0], ids[1], input);
        break;
      case "request":
        id = (await submitRequest(actor, input)).id;
        break;
      case "notifications":
        await db.notification.updateMany({
          where: { userId: actor.id, readAt: null },
          data: { readAt: new Date() },
        });
        break;
      case "category":
        id = (await saveCategory(actor, input, ids[0])).id;
        break;
      case "brand":
        id = (await saveBrand(actor, input, ids[0])).id;
        break;
      case "product":
        id = (await saveProduct(actor, input, ids[0])).id;
        break;
      case "request-review":
        id = (await reviewRequest(actor, ids[0], input)).approvedProductId;
        break;
      case "wholesaler-verify":
        await verifyWholesaler(actor, ids[0]);
        break;
      case "store-review":
        await reviewStore(actor, ids[0], input);
        break;
      case "product-cost":
        affected = await updateProductDeliveryCost(actor, ids[0], input);
        break;
      case "default-cost":
        affected = await updateDefaultDeliveryCost(actor, input);
        break;
    }
    refreshTrade();
    return {
      message:
        affected === undefined
          ? "Changes saved."
          : `Updated ${affected} store listings.`,
      id,
    };
  } catch (error) {
    return { error: safeError(error) };
  }
}
export async function importPreviewAction(storeId: string, csv: string) {
  try {
    return {
      rows: await previewImport(await requireRole("WHOLESALER"), storeId, csv),
    };
  } catch (error) {
    return { error: safeError(error) };
  }
}
export async function importConfirmAction(storeId: string, csv: string) {
  try {
    const result = await confirmImport(
      await requireRole("WHOLESALER"),
      storeId,
      csv,
    );
    refreshTrade();
    return { result };
  } catch (error) {
    return { error: safeError(error) };
  }
}
export async function uploadTradeImageAction(
  kind: string,
  id: string,
  form: FormData,
) {
  try {
    const actor =
      kind === "profile"
        ? await requireAuth()
        : await requireRole(
            ["store-logo", "store-cover", "product-request"].includes(kind)
              ? "WHOLESALER"
              : "ADMIN",
          );
    const file = form.get("image");
    if (!(file instanceof File)) invalid("Choose an image.");
    await uploadTradeImage(actor, kind, id, file, form.get("alt"));
    refreshTrade();
    return { message: "Image uploaded." };
  } catch (error) {
    return { error: safeError(error) };
  }
}
export async function manageTradeImageAction(
  kind: string,
  id: string,
  input: string,
) {
  try {
    const actor =
      kind === "profile"
        ? await requireAuth()
        : await requireRole(
            ["store-logo", "store-cover", "product-request"].includes(kind)
              ? "WHOLESALER"
              : "ADMIN",
          );
    const operation = z.enum(["primary", "remove"]).parse(input);
    await manageTradeImage(actor, id, operation);
    refreshTrade();
    return {
      message:
        operation === "primary" ? "Primary image updated." : "Image removed.",
    };
  } catch (error) {
    return { error: safeError(error) };
  }
}

export async function selectStoreAction(id: string) {
  try {
    const { cookies } = await import("next/headers");
    const { selectedStoreCookie } = await import("@/modules/stores/selection");
    const { ownedStore } = await import("@/modules/stores/repository");
    const actor = await requireRole("WHOLESALER");
    const store = await ownedStore(actor.id, id);
    (await cookies()).set(selectedStoreCookie, store.id, {
      httpOnly: true,
      sameSite: "lax",
      path: "/wholesaler",
      maxAge: 60 * 60 * 24 * 90,
      secure:
        process.env.NEXTAUTH_URL?.startsWith("https:") ??
        process.env.VERCEL === "1",
    });
    revalidatePath("/wholesaler", "layout");
    return { message: "Store selected." };
  } catch (error) {
    return { error: safeError(error) };
  }
}
