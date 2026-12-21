"use client";

import { useId, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { MutationForm, type Field } from "@/components/forms/mutation-form";
import {
  importConfirmAction,
  importPreviewAction,
  tradeAction,
} from "@/modules/trade/actions";
import { LocalImage, sendImage, TradeForm } from "./forms";
import { enumOptions } from "./common";

const quantityFields: Field[] = [
  { name: "sellingPrice", label: "Wholesale price (₹)" },
  {
    name: "minimumOrderQuantity",
    label: "Minimum order quantity",
    type: "number",
    min: 1,
    value: 1,
  },
  {
    name: "maximumOrderQuantity",
    label: "Maximum order quantity",
    type: "number",
    min: 1,
    optional: true,
  },
  {
    name: "lowStockThreshold",
    label: "Low-stock threshold",
    type: "number",
    min: 0,
    value: 5,
  },
  { name: "sellerSku", label: "Seller SKU", optional: true },
];
function paise(value: string) {
  if (!/^\d{1,10}(?:\.\d{1,2})?$/.test(value.trim())) return null;
  const [whole, fraction = ""] = value.trim().split(".");
  return BigInt(whole) * 100n + BigInt(fraction.padEnd(2, "0"));
}
export function ListingForm({
  storeId,
  productId,
  listingId,
  charge,
  values = {},
}: {
  storeId: string;
  productId: string;
  listingId?: string;
  charge: string;
  values?: Record<string, string | number | null>;
}) {
  const [price, setPrice] = useState(String(values.sellingPrice ?? ""));
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const fields = quantityFields
    .slice(1)
    .map((field) => ({ ...field, value: values[field.name] ?? field.value }));
  if (listingId)
    fields.push({
      name: "reason",
      label: "Price change reason",
      optional: true,
      value: "",
    });
  else
    fields.push({
      name: "initialStock",
      label: "Initial stock in packages",
      type: "number",
      min: 0,
      value: 0,
    });
  const parsed = paise(price);
  const total = parsed === null ? null : parsed + (paise(charge) ?? 0n);
  return (
    <section className="panel page-stack">
      <h2>{listingId ? "Listing details" : "Set up your listing"}</h2>
      <form
        className="form-stack"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setMessage("");
          const data = Object.fromEntries(new FormData(event.currentTarget));
          try {
            const result = await tradeAction(
              listingId ? "listing-edit" : "listing",
              listingId ? [storeId, listingId] : [storeId],
              listingId ? data : { ...data, productId },
            );
            if (result.error) setMessage(result.error.message);
            else if (!listingId && result.id) {
              router.push(
                `/wholesaler/stores/${storeId}/products/${result.id}`,
              );
              router.refresh();
            } else {
              setMessage(result.message ?? "Saved.");
              router.refresh();
            }
          } catch {
            setMessage("Unable to save the listing.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <div className="form-grid">
          <label className="field">
            Wholesale price (₹)
            <input
              name="sellingPrice"
              required
              inputMode="decimal"
              value={price}
              onChange={(event) => setPrice(event.target.value)}
            />
          </label>
          {fields.map((field) => (
            <label className="field" key={field.name}>
              {field.label}
              {field.optional ? " (optional)" : ""}
              <input
                name={field.name}
                type={field.type}
                min={field.min}
                defaultValue={field.value ?? ""}
                required={!field.optional}
              />
            </label>
          ))}
        </div>
        <div className="trade-cost-summary">
          <p>
            Platform delivery charge <strong>₹{charge}</strong>
          </p>
          <p>
            Estimated total per package{" "}
            <strong>
              {total === null
                ? "—"
                : `₹${total / 100n}.${String(total % 100n).padStart(2, "0")}`}
            </strong>
          </p>
        </div>
        <p className="muted">
          Final delivery pricing may depend on future checkout rules.
        </p>
        {message && (
          <p className="notice" role="status">
            {message}
          </p>
        )}
        <div>
          <Button type="submit" disabled={busy}>
            {busy ? "Saving…" : listingId ? "Save listing" : "Create listing"}
          </Button>
        </div>
      </form>
    </section>
  );
}

const operations = [
  ["STOCK_IN", "Add stock"],
  ["STOCK_OUT", "Remove stock outside orders"],
  ["ADJUSTMENT", "Set a corrected total"],
  ["DAMAGED", "Remove damaged stock"],
  ["EXPIRED", "Remove expired stock"],
] as const;
export function StockControl({
  storeId,
  listingId,
  stock,
  reserved,
}: {
  storeId: string;
  listingId: string;
  stock: number;
  reserved: number;
}) {
  const router = useRouter();
  const [operation, setOperation] = useState<string>("STOCK_IN");
  const dialog = useRef<HTMLDialogElement>(null);
  const title = useId();
  const [quantity, setQuantity] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const numeric = Number(quantity);
  const predicted =
    operation === "ADJUSTMENT"
      ? numeric
      : stock + (operation === "STOCK_IN" ? numeric : -numeric);
  const valid =
    quantity !== "" &&
    Number.isInteger(numeric) &&
    (numeric > 0 || operation === "ADJUSTMENT") &&
    predicted >= reserved &&
    predicted <= 1_000_000_000 &&
    predicted !== stock;
  return (
    <div className="trade-stock">
      <Button
        variant="outline"
        onClick={() => {
          setMessage("");
          dialog.current?.showModal();
        }}
      >
        Update stock
      </Button>
      <dialog
        className="panel trade-dialog"
        ref={dialog}
        aria-labelledby={title}
        onCancel={(event) => {
          if (busy) event.preventDefault();
        }}
      >
        <h2 id={title}>Update stock</h2>
        <form
          className="form-stack"
          onSubmit={async (event) => {
            event.preventDefault();
            if (!valid) return;
            const data = Object.fromEntries(new FormData(event.currentTarget));
            setBusy(true);
            setMessage("");
            try {
              const result = await tradeAction("stock", [storeId, listingId], {
                ...data,
                expectedStock: stock,
              });
              setMessage(result.error?.message ?? result.message ?? "");
              if (!result.error) {
                setQuantity("");
                router.refresh();
              }
            } catch {
              setMessage("Could not update stock.");
            } finally {
              setBusy(false);
            }
          }}
        >
          <p>
            Current stock <strong>{stock}</strong> · Reserved{" "}
            <strong>{reserved}</strong>
          </p>
          <label className="field">
            Operation
            <select
              name="operation"
              value={operation}
              onChange={(event) => setOperation(event.target.value)}
            >
              {operations.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </label>
          <label className="field">
            {operation === "ADJUSTMENT"
              ? "Corrected stock total"
              : "Number of packages"}
            <input
              name="quantity"
              type="number"
              min={operation === "ADJUSTMENT" ? 0 : 1}
              value={quantity}
              onChange={(event) => setQuantity(event.target.value)}
              required
            />
          </label>
          <label className="field">
            Reason{operation === "STOCK_IN" ? " (optional)" : ""}
            <input
              name="reason"
              maxLength={300}
              required={operation !== "STOCK_IN"}
            />
          </label>
          <p aria-live="polite">
            Expected stock <strong>{valid ? predicted : "—"}</strong>
          </p>
          {message && (
            <p className="notice" role="status">
              {message}
            </p>
          )}
          <div className="actions">
            <Button type="submit" disabled={busy || !valid}>
              Confirm stock change
            </Button>
            <Button
              variant="outline"
              disabled={busy}
              onClick={() => dialog.current?.close()}
            >
              Close
            </Button>
          </div>
        </form>
      </dialog>
    </div>
  );
}
type Preview = { row: number; sku?: string; error?: string; charge?: string };
export function CsvImport({
  storeId,
  limit,
}: {
  storeId: string;
  limit: number;
}) {
  const [csv, setCsv] = useState("");
  const [rows, setRows] = useState<Preview[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [confirmed, setConfirmed] = useState(false);
  const valid = rows.filter((row) => !row.error).length;
  function downloadErrors() {
    const quote = (value: unknown) => {
      const text = String(value ?? "");
      return `"${(/^[=+@\-\t\r]/.test(text) ? "'" + text : text).replaceAll('"', '""')}"`;
    };
    const data = [
      "row,sku,error",
      ...rows
        .filter((row) => row.error)
        .map((row) => [row.row, row.sku, row.error].map(quote).join(",")),
    ].join("\r\n");
    const url = URL.createObjectURL(new Blob([data], { type: "text/csv" }));
    const link = document.createElement("a");
    link.href = url;
    link.download = "import-errors.csv";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <section className="panel page-stack">
      <h2>Upload product listings</h2>
      <p>
        Use master product SKUs and upload up to {limit} rows per file (128 KB).
        Existing listings keep their price and stock.
      </p>
      <form
        className="form-stack"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setMessage("");
          setRows([]);
          setConfirmed(false);
          const file = new FormData(event.currentTarget).get("csv");
          try {
            if (!(file instanceof File) || !file.size || file.size > 131072) {
              setMessage("Choose a CSV file up to 128 KB.");
              return;
            }
            const input = await file.text();
            setCsv(input);
            const result = await importPreviewAction(storeId, input);
            if (result.rows) setRows(result.rows);
            else setMessage(result.error?.message ?? "Validation failed.");
          } catch {
            setMessage("Unable to read the CSV file.");
          } finally {
            setBusy(false);
          }
        }}
      >
        <label className="field">
          CSV file
          <input
            name="csv"
            type="file"
            accept=".csv,text/csv"
            required
            onChange={() => {
              setRows([]);
              setCsv("");
              setConfirmed(false);
              setMessage("");
            }}
          />
        </label>
        <div>
          <Button type="submit" disabled={busy}>
            Validate CSV
          </Button>
        </div>
      </form>
      {rows.length > 0 && (
        <>
          <h3>{confirmed ? "Rows skipped" : "Import preview"}</h3>
          {!confirmed && (
            <p>
              {valid} valid · {rows.length - valid} invalid
            </p>
          )}
          <ul className="trade-preview">
            {rows.map((row) => (
              <li key={row.row}>
                <strong>
                  Row {row.row} · {row.sku ?? "—"}
                </strong>{" "}
                <span>{row.error ?? `Ready · Delivery ₹${row.charge}`}</span>
              </li>
            ))}
          </ul>
          <div className="actions">
            {rows.some((row) => row.error) && (
              <Button variant="outline" onClick={downloadErrors}>
                Download errors
              </Button>
            )}
            {!confirmed && !!valid && (
              <Button
                disabled={busy}
                onClick={async () => {
                  if (!window.confirm(`Import up to ${valid} valid listings?`))
                    return;
                  setBusy(true);
                  try {
                    const result = await importConfirmAction(storeId, csv);
                    if (result.result) {
                      setConfirmed(true);
                      setRows(result.result.rejected);
                      setMessage(
                        `Imported ${result.result.imported} listings. Skipped ${result.result.rejected.length} rows.`,
                      );
                    } else
                      setMessage(result.error?.message ?? "Import failed.");
                  } catch {
                    setMessage("Import could not be completed.");
                  } finally {
                    setBusy(false);
                  }
                }}
              >
                Import valid rows
              </Button>
            )}
          </div>
        </>
      )}
      {message && (
        <p role="status" className="notice">
          {message}
        </p>
      )}
    </section>
  );
}
export function CostForm({
  productId,
  current,
  affected,
}: {
  productId?: string;
  current: string;
  affected: number;
}) {
  return (
    <div className="trade-cost-form">
      <TradeForm
        operation={productId ? "product-cost" : "default-cost"}
        ids={productId ? [productId] : []}
        fields={[
          {
            name: "cost",
            label: "Delivery cost per package (₹)",
            value: current,
          },
        ]}
        compose={(data) => data.cost}
        submit="Save cost"
        confirm={`Update this delivery charge for ${affected} existing listings?`}
        variant="outline"
      />
    </div>
  );
}
export function ReviewStoreForm({ id }: { id: string }) {
  return (
    <TradeForm
      operation="store-review"
      ids={[id]}
      fields={[{ name: "reason", label: "Rejection reason" }]}
      compose={(data) => ({ operation: "REJECT", reason: data.reason })}
      submit="Reject store"
      confirm="Reject this store and notify the wholesaler?"
      variant="outline"
    />
  );
}
export function ReviewRequestForm({
  id,
  reject,
}: {
  id: string;
  reject?: boolean;
}) {
  return (
    <TradeForm
      operation="request-review"
      ids={[id]}
      fields={[
        ...(!reject ? [{ name: "sku", label: "Equivalent master SKU" }] : []),
        { name: "remarks", label: "Admin remarks", optional: !reject },
      ]}
      compose={(data) => ({ ...data, operation: reject ? "REJECT" : "LINK" })}
      submit={reject ? "Reject request" : "Approve and link"}
      confirm={
        reject
          ? "Reject this request?"
          : "Approve this request using the selected SKU?"
      }
      variant="outline"
    />
  );
}
export function ProductEditor({
  id,
  requestId,
  initial,
  categories,
  brands,
  units,
  packaging,
}: {
  id?: string;
  requestId?: string;
  initial: Record<string, string | number | null>;
  categories: { id: string; name: string }[];
  brands: { id: string; name: string }[];
  units: string[];
  packaging: string[];
}) {
  const fields: Field[] = [
    { name: "name", label: "Product name" },
    { name: "slug", label: "Slug" },
    { name: "sku", label: "Master SKU" },
    {
      name: "categoryId",
      label: "Category",
      options: categories.map(({ id, name }) => [id, name]),
    },
    {
      name: "brandId",
      label: "Brand",
      options: brands.map(({ id, name }) => [id, name]),
      optional: true,
    },
    {
      name: "description",
      label: "Description",
      type: "textarea",
      optional: true,
    },
    { name: "barcode", label: "Barcode", optional: true },
    { name: "hsnCode", label: "HSN code", optional: true },
    { name: "baseUnit", label: "Base unit", options: enumOptions(units) },
    { name: "unitQuantity", label: "Quantity per base item" },
    {
      name: "packagingType",
      label: "Packaging type",
      options: enumOptions(packaging),
    },
    {
      name: "unitsPerPackage",
      label: "Items per package",
      type: "number",
      min: 1,
    },
    { name: "netWeightGrams", label: "Net weight (g)", optional: true },
    { name: "grossWeightGrams", label: "Gross weight (g)", optional: true },
    { name: "lengthCm", label: "Length (cm)", optional: true },
    { name: "widthCm", label: "Width (cm)", optional: true },
    { name: "heightCm", label: "Height (cm)", optional: true },
    { name: "mrp", label: "Package MRP (₹)", optional: true },
    { name: "taxRate", label: "Tax rate (%)", optional: true },
    {
      name: "active",
      label: "Catalog status",
      options: [
        ["yes", "Active"],
        ["no", "Inactive"],
      ],
    },
  ].map((field) => ({ ...field, value: initial[field.name] }) as Field);
  if (requestId)
    fields.push({ name: "remarks", label: "Approval remarks", optional: true });
  return (
    <TradeForm
      operation={requestId ? "request-review" : "product"}
      ids={requestId ? [requestId] : id ? [id] : []}
      fields={fields}
      compose={({ active, remarks, ...data }) => {
        const product = { ...data, isActive: active === "yes" };
        return requestId ? { operation: "CREATE", product, remarks } : product;
      }}
      href="/admin/catalog/products/{id}/edit"
      submit={
        requestId
          ? "Create product and approve request"
          : "Save catalog product"
      }
      confirm={
        requestId
          ? "Approve this request and create the catalog product?"
          : undefined
      }
    />
  );
}
export function CatalogEntityForm({
  kind,
  id,
  fields,
  active,
}: {
  kind: "category" | "brand";
  id?: string;
  fields: Field[];
  active: boolean;
}) {
  return (
    <TradeForm
      operation={kind}
      ids={id ? [id] : []}
      fields={[
        ...fields,
        {
          name: "active",
          label: "Status",
          options: [
            ["yes", "Active"],
            ["no", "Inactive"],
          ],
          value: active ? "yes" : "no",
        },
      ]}
      compose={({ active, ...data }) => ({
        ...data,
        isActive: active === "yes",
      })}
      submit={id ? "Save changes" : `Create ${kind}`}
      href={`/admin/catalog/${kind === "category" ? "categories" : "brands"}?edit={id}`}
    />
  );
}
export function RequestForm({
  stores,
  categories,
  selected,
  enabled,
}: {
  stores: { id: string; name: string }[];
  categories: { id: string; name: string }[];
  selected?: string;
  enabled: boolean;
}) {
  const router = useRouter();
  const [image, setImage] = useState<File>();
  const [saved, setSaved] = useState<string>();
  const fields: Field[] = [
    {
      name: "storeId",
      label: "Store",
      options: stores.map(({ id, name }) => [id, name]),
      value: selected,
    },
    { name: "productName", label: "Product name" },
    { name: "packagingDetails", label: "Packaging details" },
    {
      name: "description",
      label: "Description",
      type: "textarea",
      optional: true,
    },
    {
      name: "suggestedCategoryId",
      label: "Suggested category",
      options: categories.map(({ id, name }) => [id, name]),
      optional: true,
    },
    { name: "suggestedBrandName", label: "Suggested brand", optional: true },
    { name: "barcode", label: "Barcode", optional: true },
    { name: "unitQuantity", label: "Base item quantity", optional: true },
    {
      name: "unitsPerPackage",
      label: "Items per package",
      type: "number",
      min: 1,
      optional: true,
    },
    { name: "weightGrams", label: "Package weight (g)", optional: true },
  ];
  return (
    <MutationForm
      fields={saved ? [] : fields}
      submit={saved ? "Retry image" : "Submit product request"}
      run={async (data) => {
        let id = saved;
        if (!id) {
          const result = await tradeAction("request", [], data);
          if (result.error || !result.id) return result;
          id = result.id;
          setSaved(id);
        }
        if (image) {
          const result = await sendImage("product-request", id, image);
          if (result.error)
            return {
              error: { message: `Request saved. ${result.error.message}` },
            };
        }
        router.push(`/wholesaler/product-requests/${id}`);
        router.refresh();
        return { message: "Product request submitted." };
      }}
    >
      {!saved &&
        (enabled ? (
          <label className="field">
            Product image (optional)
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={(event) => setImage(event.target.files?.[0])}
            />
          </label>
        ) : (
          <p className="muted">
            Uploads are disabled until object storage is configured.
          </p>
        ))}
      {image && <LocalImage file={image} alt="Selected product image" />}
      {saved && (
        <Button
          variant="outline"
          onClick={() => router.push(`/wholesaler/product-requests/${saved}`)}
        >
          Open request
        </Button>
      )}
    </MutationForm>
  );
}
