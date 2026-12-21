"use server";
import { revalidatePath } from "next/cache";
import { requireAuth } from "@/lib/authorization";
import { safeError } from "@/lib/errors";
import { roles } from "@/modules/auth/roles";
import type { Actor } from "./repository";
import { updateAvailability, updateProfile, updateRadius } from "./service";
import {
  changeDefault,
  deleteAddress,
  saveAddress,
} from "@/modules/addresses/service";

async function mutate(
  work: (actor: Actor) => Promise<unknown>,
  message: string,
) {
  try {
    const actor = await requireAuth();
    await work(actor);
    revalidatePath(roles[actor.role].path, "layout");
    return { message };
  } catch (error) {
    return { error: safeError(error) };
  }
}
export async function profileAction(input: unknown) {
  return mutate((actor) => updateProfile(actor, input), "Profile saved.");
}
export async function radiusAction(input: unknown) {
  return mutate((actor) => updateRadius(actor, input), "Search radius saved.");
}
export async function availabilityAction(input: unknown) {
  return mutate(
    (actor) => updateAvailability(actor, input),
    "Availability updated.",
  );
}
export async function addressAction(input: unknown, id?: string) {
  return mutate((actor) => saveAddress(actor, input, id), "Address saved.");
}
export async function deleteAddressAction(id: string) {
  return mutate((actor) => deleteAddress(actor, id), "Address deleted.");
}
export async function defaultAddressAction(id: string) {
  return mutate(
    (actor) => changeDefault(actor, id),
    "Default address updated.",
  );
}
