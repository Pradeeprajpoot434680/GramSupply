"use client";
import {
  useEffect,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { deliveryAction } from "@/modules/deliveries/actions";

export function DeliveryForm({
  operation,
  id = "",
  label,
  children,
  hidden = {},
}: {
  operation: string;
  id?: string;
  label: string;
  children?: ReactNode;
  hidden?: Record<string, string>;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [message, setMessage] = useState("");
  const [ok, setOk] = useState(true);
  return (
    <form
      className="grid max-w-xl items-start gap-2"
      onSubmit={(event) => {
        event.preventDefault();
        const submitter = (event.nativeEvent as SubmitEvent).submitter;
        const data = new FormData(event.currentTarget, submitter);
        for (const [key, value] of Object.entries(hidden)) data.set(key, value);
        start(async () => {
          const result = await deliveryAction(operation, id, data);
          setOk(result.ok);
          setMessage(result.message);
          if (
            result.ok &&
            operation !== "issue-code" &&
            data.get("intent") !== "preview"
          )
            router.refresh();
        });
      }}
    >
      {children}
      <div>
        <button disabled={pending} className="button button-outline">
          {pending ? "Saving…" : label}
        </button>
      </div>
      {message && (
        <p aria-live="polite" className={ok ? "font-medium" : "market-warning"}>
          {message}
        </p>
      )}
    </form>
  );
}

export function LocationForm({ id }: { id?: string }) {
  const [sharing, setSharing] = useState(false);
  const latest = useRef(0);
  const inflight = useRef(false);
  const floor = Number(
    process.env.NEXT_PUBLIC_DELIVERY_LOCATION_INTERVAL_SECONDS ?? 20,
  );
  const minimum = Number.isFinite(floor) ? Math.max(15, floor) * 1000 : 20_000;
  const [position, setPosition] = useState<GeolocationCoordinates | null>(null);
  const [message, setMessage] = useState("");
  useEffect(() => {
    if (!id || !sharing || !navigator.geolocation) return;
    let mounted = true;
    const watch = navigator.geolocation.watchPosition(
      async ({ coords }) => {
        if (
          document.visibilityState !== "visible" ||
          inflight.current ||
          Date.now() - latest.current < minimum
        )
          return;
        latest.current = Date.now();
        inflight.current = true;
        try {
          const data = new FormData();
          for (const key of ["latitude", "longitude", "accuracy"] as const)
            data.set(
              key === "accuracy" ? "accuracyMeters" : key,
              String(coords[key]),
            );
          const response = await deliveryAction("location", id, data);
          if (mounted)
            setMessage(response.ok ? "Location shared." : response.message);
        } catch {
          if (mounted)
            setMessage(
              "Location could not be sent. The next update will retry.",
            );
        } finally {
          inflight.current = false;
        }
      },
      (error) => setMessage(error.message),
      { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 },
    );
    return () => {
      mounted = false;
      navigator.geolocation.clearWatch(watch);
    };
  }, [id, sharing, minimum]);
  return (
    <div className="space-y-3">
      {id && (
        <label className="block">
          <input
            type="checkbox"
            checked={sharing}
            onChange={(event) => setSharing(event.currentTarget.checked)}
          />{" "}
          Share location while this screen is open
        </label>
      )}
      <button
        type="button"
        className="button button-outline"
        onClick={() => {
          if (!navigator.geolocation) {
            setMessage("Location is unavailable.");
            return;
          }
          navigator.geolocation.getCurrentPosition(
            (value) => {
              setPosition(value.coords);
              setMessage("Location is ready to share.");
            },
            (error) => setMessage(error.message),
            { timeout: 10000, enableHighAccuracy: true },
          );
        }}
      >
        Use current location
      </button>
      {message && <p aria-live="polite">{message}</p>}
      <DeliveryForm operation="location" id={id} label="Share location">
        <div
          className="flex flex-wrap gap-2"
          key={
            position ? `${position.latitude},${position.longitude}` : "manual"
          }
        >
          <label className="grid gap-1">
            Latitude
            <input
              name="latitude"
              type="number"
              step="any"
              min="-90"
              max="90"
              required
              defaultValue={position?.latitude}
              className="rounded border px-3 py-2"
            />
          </label>
          <label className="grid gap-1">
            Longitude
            <input
              name="longitude"
              type="number"
              step="any"
              min="-180"
              max="180"
              required
              defaultValue={position?.longitude}
              className="rounded border px-3 py-2"
            />
          </label>
          {position && (
            <input
              type="hidden"
              name="accuracyMeters"
              value={position.accuracy}
            />
          )}
        </div>
      </DeliveryForm>
    </div>
  );
}

export function TrackingRefresh() {
  const router = useRouter();
  useEffect(() => {
    const id = window.setInterval(() => {
      if (document.visibilityState === "visible") router.refresh();
    }, 30_000);
    return () => window.clearInterval(id);
  }, [router]);
  return (
    <button
      type="button"
      className="button button-outline"
      onClick={() => router.refresh()}
    >
      Refresh tracking
    </button>
  );
}
