"use server";
import { requireAuth } from "@/lib/authorization";
import { safeError } from "@/lib/errors";
import { moderateReview, reportReview, saveReview } from "./service";
export async function reviewAction(
  operation: string,
  id: string,
  form: FormData,
) {
  try {
    const actor = await requireAuth(),
      value = Object.fromEntries(form);
    if (operation === "save") await saveReview(actor, value);
    else if (operation === "report")
      await reportReview(actor, id, value.reason);
    else if (operation === "moderate") await moderateReview(actor, id, value);
    else return { ok: false, message: "Unknown review operation." };
    return {
      ok: true,
      message:
        operation === "save" ? "Review submitted for moderation." : "Saved.",
    };
  } catch (error) {
    return { ok: false, message: safeError(error).message };
  }
}
