"use client";

import { useEffect, useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  Heart,
  LocateFixed,
  MapPin,
  Minus,
  Plus,
  Search,
  ShoppingCart,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { marketAction } from "@/modules/marketplace/actions";
import { LocationMap } from "@/components/seller/map-loader";

type Operation = Parameters<typeof marketAction>[0];
export function MarketButton({
  op,
  id,
  input,
  children,
  confirm,
  quiet = false,
  onSaved,
  label,
  pressed,
}: {
  op: Operation;
  id?: string;
  input?: unknown;
  children: React.ReactNode;
  confirm?: string;
  quiet?: boolean;
  onSaved?: (saved: boolean) => void;
  label?: string;
  pressed?: boolean;
}) {
  const router = useRouter();
  const [result, setResult] = useState("");
  const [busy, setBusy] = useState(false);
  return (
    <span className="market-operation">
      <Button
        variant={quiet ? "outline" : "primary"}
        disabled={busy}
        aria-label={label}
        aria-pressed={pressed}
        onClick={async () => {
          if (confirm && !window.confirm(confirm)) return;
          setBusy(true);
          setResult("");
          try {
            const response = await marketAction(op, input, id);
            if (response.error) {
              setResult(response.error.message);
              return;
            }
            if (response.saved !== undefined) onSaved?.(response.saved);
            setResult(op === "add" ? "Added to cart." : "Saved.");
            router.refresh();
          } catch {
            setResult("Could not save your changes. Try again.");
          } finally {
            setBusy(false);
          }
        }}
      >
        {busy ? "Saving…" : children}
      </Button>
      {result && <small role="status">{result}</small>}
    </span>
  );
}
export function SaveProduct({
  id,
  saved = false,
}: {
  id: string;
  saved?: boolean;
}) {
  const [active, setActive] = useState(saved);
  return (
    <MarketButton
      op="toggle"
      id={id}
      quiet
      onSaved={setActive}
      label={active ? "Remove from wishlist" : "Save to wishlist"}
      pressed={active}
    >
      <Heart size={17} fill={active ? "currentColor" : "none"} />
      <span>{active ? "Saved" : "Save"}</span>
    </MarketButton>
  );
}
function rupees(value: bigint) {
  return `₹${new Intl.NumberFormat("en-IN").format(value / 100n)}.${String(value % 100n).padStart(2, "0")}`;
}
function paise(value: string) {
  const [whole, fraction = ""] = value.split(".");
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
}
export function Purchase({
  id,
  itemId,
  min,
  max,
  current,
  price,
  delivery,
  detail = false,
}: {
  id: string;
  itemId?: string;
  min: number;
  max: number;
  current?: number;
  price: string;
  delivery: string;
  detail?: boolean;
}) {
  const [input, setInput] = useState(
    String(Math.max(min, Math.min(current ?? min, max))),
  );
  const quantity = Number(input);
  const valid =
    Number.isInteger(quantity) && quantity >= min && quantity <= max;
  const label = useId();
  const units = valid ? BigInt(quantity) : 0n;
  const amount = paise(price) * units;
  const charge = paise(delivery) * units;
  return (
    <div className="market-purchase">
      {(detail || current !== undefined || itemId !== undefined) && (
        <>
          <label htmlFor={label}>
            Packages{" "}
            <small>
              · min {min}, max {max}
            </small>
          </label>
          <div className="market-stepper">
            <Button
              variant="outline"
              aria-label="Decrease quantity"
              disabled={quantity <= min}
              onClick={() => setInput(String(Math.max(min, quantity - 1)))}
            >
              <Minus size={16} />
            </Button>
            <input
              id={label}
              type="number"
              min={min}
              max={max}
              step={1}
              value={input}
              onChange={(e) => setInput(e.target.value)}
            />
            <Button
              variant="outline"
              aria-label="Increase quantity"
              disabled={quantity >= max}
              onClick={() => setInput(String(Math.min(max, quantity + 1)))}
            >
              <Plus size={16} />
            </Button>
          </div>
        </>
      )}
      {detail && (
        <dl className="market-price-list">
          <div>
            <dt>Product subtotal</dt>
            <dd>{valid ? rupees(amount) : "—"}</dd>
          </div>
          <div>
            <dt>Delivery estimate</dt>
            <dd>{valid ? rupees(charge) : "—"}</dd>
          </div>
          <div>
            <dt>Estimated total</dt>
            <dd>{valid ? rupees(amount + charge) : "—"}</dd>
          </div>
        </dl>
      )}
      {valid ? (
        <MarketButton
          op={itemId ? "quantity" : "add"}
          id={itemId}
          input={itemId ? { quantity } : { listingId: id, quantity }}
          quiet={!!itemId}
        >
          {!itemId && <ShoppingCart size={17} />}{" "}
          {itemId ? "Update quantity" : "Add to cart"}
        </MarketButton>
      ) : (
        <p className="market-warning">
          Choose a quantity from {min} to {max}.
        </p>
      )}
    </div>
  );
}
export type SavedAddress = {
  id: string;
  label: string;
  addressLine1: string;
  village: string | null;
  city: string | null;
  district: string;
  postalCode: string;
  latitude: number | null;
  longitude: number | null;
};
export function LocationPicker({
  addresses,
  selected,
  radius,
  min,
  max,
}: {
  addresses: SavedAddress[];
  selected?: string;
  radius: number;
  min: number;
  max: number;
}) {
  const router = useRouter();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useId();
  const [choice, setChoice] = useState(selected ?? "");
  const address = addresses.find((item) => item.id === choice);
  const [pin, setPin] = useState(false);
  const [latitude, setLatitude] = useState("");
  const [longitude, setLongitude] = useState("");
  const [radiusInput, setRadius] = useState(String(radius));
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  function change(item?: SavedAddress, show = false) {
    setChoice(item?.id ?? "");
    setPin(
      show || (!!item && (item.latitude === null || item.longitude === null)),
    );
    setLatitude(item?.latitude?.toString() ?? "");
    setLongitude(item?.longitude?.toString() ?? "");
    setMessage("");
  }
  function locate() {
    if (!navigator.geolocation) {
      setMessage(
        "Location is unavailable. Set the pin on the map or enter coordinates.",
      );
      return;
    }
    setPin(true);
    setMessage("Finding your location…");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setLatitude(coords.latitude.toFixed(6));
        setLongitude(coords.longitude.toFixed(6));
        setMessage("Location found. Review the pin before saving.");
      },
      (error) =>
        setMessage(
          error.code === 1
            ? "Location permission was denied. Use the map or enter coordinates."
            : "Location is unavailable or timed out. Use the map or enter coordinates.",
        ),
      { timeout: 10000 },
    );
  }
  function valid(raw: string, limit: number) {
    return (
      raw.trim() !== "" &&
      Number.isFinite(Number(raw)) &&
      Math.abs(Number(raw)) <= limit
    );
  }
  return (
    <>
      <Button
        variant="outline"
        onClick={() => {
          change(addresses.find((item) => item.id === selected));
          setRadius(String(radius));
          dialog.current?.showModal();
        }}
      >
        <MapPin size={17} />
        <span>{selected ? "Change location" : "Set delivery location"}</span>
      </Button>
      <dialog
        ref={dialog}
        aria-labelledby={heading}
        className="panel trade-dialog market-location-dialog"
        onClose={() => setPin(false)}
      >
        <div className="panel-heading">
          <h2 id={heading}>Delivery location</h2>
          <Button variant="quiet" onClick={() => dialog.current?.close()}>
            Close
          </Button>
        </div>
        <p>Choose an address with a map pin for nearby store discovery.</p>
        {addresses.length > 0 && (
          <label className="field">
            Saved address
            <select
              value={choice}
              onChange={(e) =>
                change(addresses.find((item) => item.id === e.target.value))
              }
            >
              <option value="">Choose an address</option>
              {addresses.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.label} · {item.village || item.city || item.district}
                </option>
              ))}
            </select>
          </label>
        )}
        {address && (
          <p>
            {address.addressLine1},{" "}
            {address.village || address.city || address.district}{" "}
            {address.postalCode}
          </p>
        )}
        <div className="actions">
          <Link href="/shopkeeper/addresses">Add or edit addresses</Link>
          {address && (
            <>
              <Button variant="outline" onClick={() => setPin(!pin)}>
                {pin ? "Hide map" : "Edit address pin"}
              </Button>
              <Button variant="outline" onClick={locate}>
                <LocateFixed size={16} />
                Use current location
              </Button>
            </>
          )}
        </div>
        {pin && address && (
          <div className="page-stack">
            <p className="muted">
              Tap the map or drag the marker, or enter coordinates manually.
            </p>
            <LocationMap
              lat={valid(latitude, 90) ? Number(latitude) : 26.4499}
              lng={valid(longitude, 180) ? Number(longitude) : 74.6399}
              onPick={(lat, lng) => {
                setLatitude(lat.toFixed(6));
                setLongitude(lng.toFixed(6));
              }}
            />
            <div className="form-grid">
              <label className="field">
                Latitude
                <input
                  inputMode="decimal"
                  value={latitude}
                  onChange={(e) => setLatitude(e.target.value)}
                />
              </label>
              <label className="field">
                Longitude
                <input
                  inputMode="decimal"
                  value={longitude}
                  onChange={(e) => setLongitude(e.target.value)}
                />
              </label>
            </div>
          </div>
        )}
        <hr />
        <label className="field">
          Search radius in kilometres
          <input
            type="number"
            min={min}
            max={max}
            value={radiusInput}
            onChange={(e) => setRadius(e.target.value)}
          />
        </label>
        <div className="actions market-radius">
          {[5, 10, 20, 30, 50, 100]
            .filter((km) => km >= min && km <= max)
            .map((km) => (
              <Button
                key={km}
                variant={radiusInput === String(km) ? "primary" : "outline"}
                onClick={() => setRadius(String(km))}
              >
                {km} km
              </Button>
            ))}
        </div>
        {message && (
          <p role="status" className="notice">
            {message}
          </p>
        )}
        <Button
          disabled={busy}
          onClick={async () => {
            if (
              !Number.isInteger(Number(radiusInput)) ||
              Number(radiusInput) < min ||
              Number(radiusInput) > max
            ) {
              setMessage(`Choose a radius from ${min} to ${max} km.`);
              return;
            }
            setBusy(true);
            setMessage("");
            try {
              if (address) {
                const picking =
                  pin ||
                  address.latitude === null ||
                  address.longitude === null;
                const data = picking
                  ? {
                      mode: "pin",
                      addressId: address.id,
                      coordinates: { latitude, longitude },
                    }
                  : { mode: "select", addressId: address.id };
                const result = await marketAction("location", {
                  ...data,
                  radius: radiusInput,
                });
                if (result.error) {
                  setMessage(result.error.message);
                  return;
                }
              } else {
                const result = await marketAction("radius", radiusInput);
                if (result.error) {
                  setMessage(result.error.message);
                  return;
                }
              }
              dialog.current?.close();
              router.refresh();
            } catch {
              setMessage("Could not save the location. Try again.");
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? "Saving…" : "Apply location and radius"}
        </Button>
      </dialog>
    </>
  );
}
type Suggestion = { name: string; href: string; detail: string };
export function MarketSearch({ userId }: { userId: string }) {
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [recent, setRecent] = useState<string[]>([]);
  const [results, setResults] = useState<Record<string, Suggestion[]>>({});
  const key = `gramsupply-search-${userId}`;
  useEffect(() => {
    if (!open || q.trim().length < 2) return;
    const cancel = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const response = await fetch(
          `/api/marketplace/search/suggestions?q=${encodeURIComponent(q.trim())}`,
          { signal: cancel.signal },
        );
        const body = await response.json();
        if (body.success) setResults(body.data);
      } catch {
        /* Search submit is available if suggestions fail. */
      }
    }, 350);
    return () => {
      clearTimeout(timer);
      cancel.abort();
    };
  }, [open, q]);
  function focus() {
    setOpen(true);
    try {
      const items: unknown = JSON.parse(localStorage.getItem(key) ?? "[]");
      if (Array.isArray(items))
        setRecent(
          items
            .filter((item): item is string => typeof item === "string")
            .slice(0, 5),
        );
    } catch {
      /* Storage is optional. */
    }
  }
  return (
    <form
      className="market-search"
      method="get"
      action="/shopkeeper/search"
      role="search"
      onSubmit={() => {
        const term = q.trim();
        if (!term) return;
        try {
          localStorage.setItem(
            key,
            JSON.stringify(
              [term, ...recent.filter((item) => item !== term)].slice(0, 5),
            ),
          );
        } catch {
          /* Search still submits. */
        }
      }}
      onKeyDown={(e) => {
        if (e.key === "Escape") setOpen(false);
      }}
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
    >
      <input
        name="q"
        value={q}
        onChange={(e) => {
          setResults({});
          setQ(e.target.value);
          setOpen(true);
        }}
        onFocus={focus}
        type="search"
        maxLength={150}
        placeholder="Search products, brands and stores"
        aria-label="Search marketplace"
      />
      <Button type="submit" aria-label="Search">
        <Search size={20} />
      </Button>
      {open &&
        (q.length >= 2
          ? Object.values(results).some((items) => items.length)
          : !!recent.length) && (
          <div className="market-suggestions">
            {q.length < 2 ? (
              <>
                <strong>Recent searches</strong>
                {recent.map((term) => (
                  <Link
                    key={term}
                    href={`/shopkeeper/search?q=${encodeURIComponent(term)}`}
                    onClick={() => setOpen(false)}
                  >
                    {term}
                  </Link>
                ))}
              </>
            ) : (
              Object.entries(results).flatMap(([group, items]) =>
                items.map((item) => (
                  <Link
                    href={item.href}
                    key={item.href}
                    onClick={() => setOpen(false)}
                  >
                    {item.name}
                    <small>
                      {group} · {item.detail}
                    </small>
                  </Link>
                )),
              )
            )}
          </div>
        )}
    </form>
  );
}
export function ViewedProduct({ id }: { id: string }) {
  useEffect(() => {
    void marketAction("view", undefined, id);
  }, [id]);
  return null;
}
