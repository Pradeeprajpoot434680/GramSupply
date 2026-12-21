import {
  withActor,
  refreshAddressOnboarding,
  type Actor,
} from "@/modules/users/repository";
import { insertAddress, ownedAddress, selectDefault } from "./repository";
import { addressId, addressSchema } from "./validation";

export function saveAddress(
  actor: Actor,
  input: unknown,
  resourceId?: unknown,
) {
  const data = addressSchema.parse(input);
  const id = resourceId === undefined ? undefined : addressId.parse(resourceId);
  return withActor(actor, async (tx) => {
    if (id) {
      await ownedAddress(tx, actor.id, id);
      return tx.address.update({ where: { id, userId: actor.id }, data });
    }
    const address = await insertAddress(tx, actor.id, data);
    await refreshAddressOnboarding(tx, actor);
    return address;
  });
}

export function changeDefault(actor: Actor, resourceId: unknown) {
  const id = addressId.parse(resourceId);
  return withActor(actor, async (tx) => {
    await ownedAddress(tx, actor.id, id);
    return selectDefault(tx, actor.id, id);
  });
}

export function deleteAddress(actor: Actor, resourceId: unknown) {
  const id = addressId.parse(resourceId);
  return withActor(actor, async (tx) => {
    const address = await ownedAddress(tx, actor.id, id);
    await tx.address.delete({ where: { id, userId: actor.id } });
    if (address.isDefault) {
      const next = await tx.address.findFirst({
        where: { userId: actor.id },
        orderBy: [{ createdAt: "asc" }, { id: "asc" }],
      });
      if (next) await selectDefault(tx, actor.id, next.id);
    }
    await refreshAddressOnboarding(tx, actor);
  });
}
