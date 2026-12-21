"use server";
import { requireAuth } from "@/lib/authorization";
import { safeError } from "@/lib/errors";
import { createTicket, manageTicket, replyTicket } from "./service";
import { replyWithAttachment } from "./attachments";

export async function supportAction(
  action: string,
  id: string,
  form: FormData,
) {
  try {
    const actor = await requireAuth();
    const field = (name: string) => String(form.get(name) ?? "").trim();
    if (action === "create") {
      const ticket = await createTicket(actor, {
        category: field("category"),
        subject: field("subject"),
        description: field("description"),
        orderId: field("orderId") || undefined,
      });
      return { ok: true as const, id: ticket.id, message: "Ticket created." };
    }
    if (action === "manage")
      await manageTicket(actor, id, {
        status: field("status"),
        priority: field("priority"),
        assignedAdminId: field("assignedAdminId") || null,
        reason: field("reason"),
      });
    else if (action === "reply") {
      const input = {
        message: field("message"),
        internal: form.get("internal") === "on",
      };
      const file = form.get("file");
      if (file instanceof File && file.size)
        await replyWithAttachment(actor, id, input, file);
      else await replyTicket(actor, id, input);
    } else return { ok: false as const, message: "Unknown support operation." };
    return { ok: true as const, id, message: "Saved." };
  } catch (error) {
    return { ok: false as const, message: safeError(error).message };
  }
}
