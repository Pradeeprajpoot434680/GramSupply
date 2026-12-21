import { revalidatePath } from "next/cache";
import { dashboardUser, requireRole } from "@/lib/authorization";
import {
  commerceMaintenance,
  setCommerceMaintenance,
} from "@/modules/operations/maintenance";

async function change(form: FormData) {
  "use server";
  const version = form.get("state");
  if (version !== "paused" && version !== "open")
    throw new Error("Invalid maintenance action.");
  await setCommerceMaintenance(await requireRole("ADMIN"), {
    enabled: version === "paused",
    reason: form.get("reason"),
  });
  revalidatePath("/admin/operations/maintenance");
}

export default async function Page() {
  await dashboardUser("ADMIN");
  const paused = await commerceMaintenance();
  return (
    <main className="wrap space-y-4 py-8">
      <h1 className="text-3xl font-bold">Commerce maintenance</h1>
      <p>New commerce activity is {paused ? "paused" : "open"}.</p>
      <form action={change} className="panel space-y-3">
        <input type="hidden" name="state" value={paused ? "open" : "paused"} />
        <label className="block">
          Reason{" "}
          <input
            name="reason"
            minLength={8}
            maxLength={300}
            required
            className="input"
          />
        </label>
        <button className="button button-primary">
          {paused ? "Resume commerce" : "Pause new commerce"}
        </button>
      </form>
    </main>
  );
}
