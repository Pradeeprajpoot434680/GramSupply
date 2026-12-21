"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { Bell } from "lucide-react";
import { selectStoreAction } from "@/modules/trade/actions";
export function StoreSelector({
  selection,
  unread,
}: {
  selection: { stores: { id: string; name: string }[]; selected?: string };
  unread: number;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const routeStore = pathname.split("/")[3];
  const current =
    selection.stores.find((store) => store.id === routeStore)?.id ??
    selection.selected;
  return (
    <div className="trade-selector">
      {selection.stores.length ? (
        <label>
          Store
          <select
            disabled={busy}
            value={current ?? ""}
            aria-label="Selected store"
            onChange={async (event) => {
              const id = event.target.value;
              setBusy(true);
              setMessage("");
              try {
                const result = await selectStoreAction(id);
                if (result.error) {
                  setMessage(result.error.message);
                  return;
                }
                if (
                  pathname.startsWith("/wholesaler/stores/") &&
                  routeStore !== "new"
                ) {
                  const view = pathname.split("/")[4];
                  router.push(
                    `/wholesaler/stores/${id}${view === "products" || view === "inventory" ? "/" + view : ""}`,
                  );
                } else router.refresh();
              } catch {
                setMessage("Could not switch stores.");
              } finally {
                setBusy(false);
              }
            }}
          >
            {selection.stores.map((store) => (
              <option key={store.id} value={store.id}>
                {store.name}
              </option>
            ))}
          </select>
        </label>
      ) : (
        <Link href="/wholesaler/stores/new">Register store</Link>
      )}
      <Link
        className="trade-bell"
        href="/wholesaler/notifications"
        aria-label={`Notifications, ${unread} unread`}
      >
        <Bell size={18} />
        {unread > 0 && <small>{unread}</small>}
      </Link>
      {message && (
        <p role="alert" className="trade-selector-message">
          {message}
        </p>
      )}
    </div>
  );
}
