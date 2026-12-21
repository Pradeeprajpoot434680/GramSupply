"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { Button } from "@/components/ui/button";
import { tradeAction } from "@/modules/trade/actions";
import { LocalImage, sendImage } from "./forms";
import { LocationMap } from "./map-loader";
import { weekdays } from "@/modules/stores/validation";

type Day = {
  dayOfWeek: number;
  openingTime: string;
  closingTime: string;
  isClosed: boolean;
};
export type StoreFormValues = {
  name: string;
  description: string;
  contactName: string;
  contactPhone: string;
  contactEmail: string;
  gstNumber: string;
  businessLicenseNumber: string;
  addressLine1: string;
  addressLine2: string;
  village: string;
  landmark: string;
  city: string;
  district: string;
  state: string;
  postalCode: string;
  latitude: string;
  longitude: string;
  minimumOrderAmount: string;
  hours: Day[];
};
const business = [
  ["name", "Store name"],
  ["description", "Store description"],
  ["contactName", "Contact person"],
  ["contactPhone", "Contact phone"],
  ["contactEmail", "Contact email"],
  ["gstNumber", "GSTIN (optional)"],
  ["businessLicenseNumber", "Business licence (optional)"],
] as const;
const address = [
  ["addressLine1", "Address line"],
  ["addressLine2", "Address line 2"],
  ["village", "Village or locality"],
  ["landmark", "Landmark"],
  ["city", "City"],
  ["district", "District"],
  ["state", "State"],
  ["postalCode", "PIN code"],
  ["latitude", "Latitude"],
  ["longitude", "Longitude"],
] as const;
const steps = [
  "Business information",
  "Address and map",
  "Store images",
  "Business settings",
  "Review and submit",
];
export function StoreWizard({
  defaults,
  id,
  enabled,
}: {
  defaults: Partial<StoreFormValues>;
  id?: string;
  enabled: boolean;
}) {
  const router = useRouter();
  const { register, handleSubmit, getValues, setValue, control } =
    useForm<StoreFormValues>({
      defaultValues: {
        ...defaults,
        minimumOrderAmount: defaults.minimumOrderAmount ?? "0",
        hours:
          defaults.hours ??
          weekdays.map((_, dayOfWeek) => ({
            dayOfWeek,
            openingTime: "09:00",
            closingTime: "18:00",
            isClosed: false,
          })),
      },
    });
  const [step, setStep] = useState(0);
  const [message, setMessage] = useState("");
  const [locationMessage, setLocationMessage] = useState("");
  const [images, setImages] = useState<
    Partial<Record<"store-logo" | "store-cover", File>>
  >({});
  const [busy, setBusy] = useState(false);
  const [savedStore, setSavedStore] = useState<string>();
  const [latitude, longitude] = useWatch({
    control,
    name: ["latitude", "longitude"],
  });
  const hours = useWatch({ control, name: "hours" });
  function place(lat: number, lng: number) {
    setValue("latitude", lat.toFixed(6));
    setValue("longitude", lng.toFixed(6));
  }
  function locate() {
    if (!navigator.geolocation) {
      setLocationMessage(
        "Geolocation is unavailable. Enter coordinates or use the map.",
      );
      return;
    }
    setLocationMessage("Finding location…");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        place(coords.latitude, coords.longitude);
        setLocationMessage(
          "Location added. Confirm the pin before continuing.",
        );
      },
      (error) =>
        setLocationMessage(
          error.code === 1
            ? "Location permission was denied. Use the map or enter coordinates."
            : "Your location is unavailable. Use the map or enter coordinates.",
        ),
      { timeout: 10000 },
    );
  }
  function next() {
    const values = getValues();
    if (
      step === 0 &&
      (!values.name?.trim() ||
        !values.contactName?.trim() ||
        !values.contactPhone?.trim() ||
        !values.contactEmail?.trim())
    ) {
      setMessage("Enter the store name and contact details.");
      return;
    }
    if (
      step === 1 &&
      (!values.addressLine1 ||
        !(values.village || values.city) ||
        !values.district ||
        !values.state ||
        !values.postalCode ||
        !latitude ||
        !longitude)
    ) {
      setMessage("Enter the address and choose a map location.");
      return;
    }
    setMessage("");
    setStep(step + 1);
  }
  const parsedLat = Number(latitude),
    parsedLng = Number(longitude);
  const mapLat =
    latitude && Number.isFinite(parsedLat) && Math.abs(parsedLat) <= 90
      ? parsedLat
      : 26.4499;
  const mapLng =
    longitude && Number.isFinite(parsedLng) && Math.abs(parsedLng) <= 180
      ? parsedLng
      : 74.6399;
  const values = getValues();
  return (
    <form
      className="panel page-stack"
      onSubmit={handleSubmit(async (data) => {
        if (step < 4 && !savedStore) {
          next();
          return;
        }
        setBusy(true);
        setMessage("");
        try {
          let storeId = savedStore;
          if (!storeId) {
            const result = await tradeAction("store", id ? [id] : [], data);
            if (result.error || !result.id) {
              setMessage(result.error?.message ?? "Store could not be saved.");
              return;
            }
            storeId = result.id;
            setSavedStore(storeId);
          }
          const failures = [];
          for (const kind of ["store-logo", "store-cover"] as const) {
            const image = images[kind];
            if (!image) continue;
            const result = await sendImage(kind, storeId, image);
            if (result.error) failures.push(result.error.message);
            else setImages((current) => ({ ...current, [kind]: undefined }));
          }
          if (failures.length) {
            setMessage(
              `Store saved. ${failures.join(" ")} Retry images or open your store.`,
            );
            return;
          }
          router.push(`/wholesaler/stores/${storeId}`);
          router.refresh();
        } catch {
          setMessage("The operation could not be completed. Please try again.");
        } finally {
          setBusy(false);
        }
      })}
    >
      <ol className="trade-wizard-steps">
        {steps.map((label, index) => (
          <li key={label} aria-current={step === index ? "step" : undefined}>
            {index + 1}. {label}
          </li>
        ))}
      </ol>
      <h2>{steps[step]}</h2>
      {step === 0 && (
        <div className="form-grid">
          {business.map(([name, label]) => (
            <label className="field" key={name}>
              {label}
              {name === "description" ? (
                <textarea {...register(name)} rows={3} />
              ) : (
                <input
                  {...register(name)}
                  type={
                    name === "contactEmail"
                      ? "email"
                      : name === "contactPhone"
                        ? "tel"
                        : "text"
                  }
                />
              )}
            </label>
          ))}
        </div>
      )}
      {step === 1 && (
        <>
          <div className="form-grid">
            {address.map(([name, label]) => (
              <label className="field" key={name}>
                {label}
                <input
                  {...register(name)}
                  inputMode={
                    name === "latitude" || name === "longitude"
                      ? "decimal"
                      : name === "postalCode"
                        ? "numeric"
                        : undefined
                  }
                />
              </label>
            ))}
          </div>
          <div>
            <Button variant="outline" onClick={locate}>
              Use my current location
            </Button>
            <p role="status">{locationMessage}</p>
          </div>
          <p className="muted">
            Tap the map or drag the marker to your store. You can also enter
            coordinates manually.
          </p>
          <LocationMap lat={mapLat} lng={mapLng} onPick={place} />
        </>
      )}
      {step === 2 && (
        <>
          {!enabled ? (
            <p className="notice">
              Uploads are disabled until object storage is configured. You can
              register without images.
            </p>
          ) : (
            <div className="form-grid">
              {(["store-logo", "store-cover"] as const).map((kind) => (
                <div key={kind} className="field">
                  <label>
                    {kind === "store-logo" ? "Store logo" : "Cover image"}
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(event) =>
                        setImages({
                          ...images,
                          [kind]: event.target.files?.[0],
                        })
                      }
                    />
                  </label>
                  {images[kind] && (
                    <>
                      <LocalImage
                        file={images[kind]}
                        alt="Selected image preview"
                      />
                      <Button
                        variant="outline"
                        onClick={() =>
                          setImages({ ...images, [kind]: undefined })
                        }
                      >
                        Remove selection
                      </Button>
                    </>
                  )}
                </div>
              ))}
            </div>
          )}
        </>
      )}
      {step === 3 && (
        <>
          <label className="field">
            Minimum order amount (₹)
            <input {...register("minimumOrderAmount")} inputMode="decimal" />
          </label>
          <fieldset>
            <legend>Operating hours · Asia/Kolkata</legend>
            {weekdays.map((day, index) => (
              <div className="trade-hours" key={day}>
                <strong>{day}</strong>
                <input
                  type="hidden"
                  {...register(`hours.${index}.dayOfWeek`, {
                    valueAsNumber: true,
                  })}
                />
                <label>
                  <input
                    type="checkbox"
                    {...register(`hours.${index}.isClosed`)}
                  />{" "}
                  Closed
                </label>
                <label>
                  Opens{" "}
                  <input
                    type="time"
                    disabled={hours[index]?.isClosed}
                    {...register(`hours.${index}.openingTime`)}
                  />
                </label>
                <label>
                  Closes{" "}
                  <input
                    type="time"
                    disabled={hours[index]?.isClosed}
                    {...register(`hours.${index}.closingTime`)}
                  />
                </label>
              </div>
            ))}
          </fieldset>
        </>
      )}
      {step === 4 && (
        <>
          <dl className="trade-details">
            {[...business, ...address].map(([key, label]) => (
              <div key={key}>
                <dt>{label}</dt>
                <dd>{values[key] || "—"}</dd>
              </div>
            ))}
            <div>
              <dt>Minimum order</dt>
              <dd>₹{values.minimumOrderAmount}</dd>
            </div>
            <div>
              <dt>Images</dt>
              <dd>
                {Object.values(images)
                  .filter(Boolean)
                  .map((file) => file?.name)
                  .join(", ") || "No new images"}
              </dd>
            </div>
          </dl>
          <ul>
            {hours.map((day, index) => (
              <li key={index}>
                {weekdays[index]} ·{" "}
                {day.isClosed
                  ? "Closed"
                  : `${day.openingTime}–${day.closingTime}`}
              </li>
            ))}
          </ul>
        </>
      )}
      {message && (
        <p role="alert" className="notice error">
          {message}
        </p>
      )}
      <div className="actions">
        {step > 0 && !savedStore && (
          <Button
            variant="outline"
            onClick={() => {
              setStep(step - 1);
              setMessage("");
            }}
            disabled={busy}
          >
            Back
          </Button>
        )}
        <Button type="submit" disabled={busy}>
          {busy
            ? "Saving…"
            : savedStore
              ? "Retry images"
              : step < 4
                ? "Continue"
                : id
                  ? "Save store"
                  : "Submit for verification"}
        </Button>
        {savedStore && (
          <Button
            variant="outline"
            onClick={() => router.push(`/wholesaler/stores/${savedStore}`)}
          >
            Open store
          </Button>
        )}
      </div>
    </form>
  );
}
