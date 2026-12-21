"use server";
import { requireRole } from "@/lib/authorization";
import { revalidatePath } from "next/cache";
import { safeError } from "@/lib/errors";
import { z } from "zod";
import { saveMarketplaceLocation, setMarketplaceRadius } from "./location";
import { rememberListing } from "./service";
import {
  addToCart,
  removeCartLines,
  updateCartLine,
} from "@/modules/cart/service";
import {
  moveToCart,
  moveToWishlist,
  setWishlist,
} from "@/modules/wishlist/service";

const operations = z.enum([
  "location",
  "radius",
  "add",
  "quantity",
  "remove",
  "remove-store",
  "clear",
  "save",
  "toggle",
  "unsave",
  "to-cart",
  "to-wishlist",
  "view",
]);
type Operation = z.infer<typeof operations>;
export async function marketAction(
  operation: Operation,
  input?: unknown,
  id?: string,
) {
  try {
    const actor = await requireRole("SHOPKEEPER");
    let saved: boolean | undefined;
    switch (operations.parse(operation)) {
      case "location":
        await saveMarketplaceLocation(actor, input);
        break;
      case "radius":
        await setMarketplaceRadius(actor, input);
        break;
      case "add":
        await addToCart(actor, input);
        break;
      case "quantity":
        await updateCartLine(actor, id, input);
        break;
      case "remove":
        await removeCartLines(actor, { itemId: z.uuid().parse(id) });
        break;
      case "remove-store":
        await removeCartLines(actor, { storeId: z.uuid().parse(id) });
        break;
      case "clear":
        await removeCartLines(actor);
        break;
      case "save":
        saved = await setWishlist(actor, id, "save");
        break;
      case "toggle":
        saved = await setWishlist(actor, id, "toggle");
        break;
      case "unsave":
        saved = await setWishlist(actor, id, "remove");
        break;
      case "to-cart":
        await moveToCart(actor, id, input);
        break;
      case "to-wishlist":
        await moveToWishlist(actor, id);
        break;
      case "view":
        await rememberListing(actor, id);
        return {};
    }
    revalidatePath("/shopkeeper", "layout");
    return { message: "Saved.", saved };
  } catch (error) {
    return { error: safeError(error) };
  }
}
