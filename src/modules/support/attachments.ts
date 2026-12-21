import { randomUUID } from "node:crypto";
import { idSchema, missing } from "@/lib/trade";
import { audit } from "@/modules/audit/service";
import {
  cleanup,
  requestStorage,
  stageStorageUpload,
  validateImage,
} from "@/modules/storage/service";
import { withActor, type Actor } from "@/modules/users/repository";
import { rateLimit } from "@/lib/rate-limit";
import { getTicket, replyTicket } from "./service";

export async function replyWithAttachment(
  actor: Actor,
  id: string,
  input: unknown,
  file: File,
) {
  await getTicket(actor, id);
  await rateLimit("support.upload", actor.id, 12, 3600);
  const path = `support/${idSchema.parse(id)}/${randomUUID()}.webp`;
  await stageStorageUpload(path, await validateImage(file));
  try {
    await replyTicket(actor, id, input, path);
  } catch (error) {
    await cleanup(path);
    throw error;
  }
}
export async function readSupportAttachment(actor: Actor, input: unknown) {
  const id = idSchema.parse(input);
  const file = await withActor(actor, async (tx) => {
    const row =
      (await tx.supportMessage.findFirst({
        where: {
          id,
          attachmentReference: { not: null },
          ...(actor.role === "ADMIN"
            ? {}
            : { internal: false, ticket: { createdById: actor.id } }),
        },
        select: { attachmentReference: true },
      })) ?? missing("Attachment");
    if (actor.role === "ADMIN")
      await audit(
        tx,
        actor.id,
        "SUPPORT_ATTACHMENT_ACCESSED",
        "SupportMessage",
        id,
      );
    return row.attachmentReference!;
  });
  return requestStorage("GET", file);
}
