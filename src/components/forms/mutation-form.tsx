"use client";

import { useId, useState, type FormEvent, type ReactNode } from "react";
import { LocateFixed } from "lucide-react";
import { Button } from "@/components/ui/button";

type Result = {
  message?: string;
  error?: { message: string; fields?: Record<string, string> };
};
type FormValues = Record<string, string | boolean>;
type Field = {
  name: string;
  label: string;
  value?: string | number | null;
  type?: string;
  optional?: boolean;
  min?: number;
  max?: number;
  options?: readonly (readonly [string, string])[];
};

export function MutationForm({
  fields = [],
  submit,
  run,
  children,
  location,
  confirm,
  variant = "primary",
}: {
  fields?: Field[];
  submit: string;
  run: (values: FormValues) => Promise<Result>;
  children?: ReactNode;
  location?: boolean;
  confirm?: string;
  variant?: "primary" | "outline" | "quiet";
}) {
  const id = useId();
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Result>({});
  const [coordinates, setCoordinates] = useState({
    latitude: String(
      fields.find((field) => field.name === "latitude")?.value ?? "",
    ),
    longitude: String(
      fields.find((field) => field.name === "longitude")?.value ?? "",
    ),
  });
  const [locating, setLocating] = useState(false);
  const [locationMessage, setLocationMessage] = useState("");
  function getLocation() {
    if (!navigator.geolocation) {
      setLocationMessage("Location is unavailable. You can enter it manually.");
      return;
    }
    setLocating(true);
    setLocationMessage("");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        setCoordinates({
          latitude: position.coords.latitude.toFixed(6),
          longitude: position.coords.longitude.toFixed(6),
        });
        setLocationMessage("Coordinates added. Check them before saving.");
        setLocating(false);
      },
      (error) => {
        setLocationMessage(
          error.code === 1
            ? "Location permission was denied. You can enter the address manually."
            : "Your location is unavailable. You can enter the address manually.",
        );
        setLocating(false);
      },
      { timeout: 10000 },
    );
  }
  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (confirm && !window.confirm(confirm)) return;
    const data = new FormData(event.currentTarget);
    const values = Object.fromEntries(
      fields.map((field) => [
        field.name,
        field.type === "checkbox"
          ? data.has(field.name)
          : String(data.get(field.name) ?? ""),
      ]),
    );
    setBusy(true);
    setResult({});
    try {
      setResult(await run(values));
      if (fields.some((field) => field.name === "drivingLicenseNumber")) {
        const input = document.getElementById(
          `${id}-drivingLicenseNumber`,
        ) as HTMLInputElement | null;
        if (input) input.value = "";
      }
    } catch {
      setResult({
        error: { message: "Unable to save your changes. Please try again." },
      });
    } finally {
      setBusy(false);
    }
  }
  return (
    <form
      onSubmit={handleSubmit}
      className={fields.length ? "form-stack" : "compact-form"}
    >
      {fields.length > 0 && (
        <div className="form-grid">
          {fields.map((field) => {
            const inputId = `${id}-${field.name}`;
            const issue = result.error?.fields?.[field.name];
            const props = {
              id: inputId,
              name: field.name,
              required: !field.optional,
              "aria-invalid": !!issue,
              "aria-describedby": issue ? `${inputId}-error` : undefined,
            };
            const coordinate =
              field.name === "latitude" || field.name === "longitude"
                ? field.name
                : undefined;
            return (
              <div className="field" key={field.name}>
                {field.type !== "checkbox" && (
                  <label htmlFor={inputId}>
                    {field.label}
                    {field.optional && <small> (optional)</small>}
                  </label>
                )}
                {field.options ? (
                  <select {...props} defaultValue={field.value ?? ""}>
                    <option value="" disabled={!field.optional}>
                      Select an option
                    </option>
                    {field.options.map(([value, label]) => (
                      <option key={value} value={value}>
                        {label}
                      </option>
                    ))}
                  </select>
                ) : field.type === "textarea" ? (
                  <textarea
                    {...props}
                    defaultValue={field.value ?? ""}
                    rows={3}
                  />
                ) : field.type === "checkbox" ? (
                  <label className="check-row">
                    <input {...props} type="checkbox" />
                    {field.label}
                  </label>
                ) : coordinate ? (
                  <input
                    {...props}
                    type="text"
                    inputMode="decimal"
                    value={coordinates[coordinate]}
                    onChange={(event) =>
                      setCoordinates({
                        ...coordinates,
                        [coordinate]: event.target.value,
                      })
                    }
                  />
                ) : (
                  <input
                    {...props}
                    type={field.type ?? "text"}
                    min={field.min}
                    max={field.max}
                    defaultValue={field.value ?? ""}
                    autoComplete={
                      field.name === "drivingLicenseNumber" ? "off" : undefined
                    }
                  />
                )}
                {issue && (
                  <small id={`${inputId}-error`} className="field-error">
                    {issue}
                  </small>
                )}
              </div>
            );
          })}
        </div>
      )}
      {location && (
        <div>
          <Button variant="outline" onClick={getLocation} disabled={locating}>
            <LocateFixed size={18} />
            {locating ? "Finding location…" : "Use my current location"}
          </Button>
          {locationMessage && <p role="status">{locationMessage}</p>}
        </div>
      )}
      {children}
      <div>
        <Button type="submit" variant={variant} disabled={busy}>
          {busy ? "Saving…" : submit}
        </Button>
      </div>
      {result.error && (
        <p role="alert" className="notice error">
          {result.error.message}
        </p>
      )}
      {result.message && (
        <p role="status" className="notice">
          {result.message}
        </p>
      )}
    </form>
  );
}
export type { Field };
