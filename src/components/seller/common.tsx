import { DebouncedSearch } from "./debounced-search";
import Image from "next/image";
import Link from "next/link";
import { Package } from "lucide-react";
import { buttonVariants } from "@/components/ui/button";
import { queryValue, type Query } from "@/lib/trade";
import type { Prisma } from "@prisma/client";

export function Heading({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children?: React.ReactNode;
}) {
  return (
    <header className="trade-heading">
      <div>
        <h1>{title}</h1>
        {description && <p>{description}</p>}
      </div>
      <div className="actions">{children}</div>
    </header>
  );
}
export function Cta({
  href,
  children,
  outline = false,
}: {
  href: string;
  children: React.ReactNode;
  outline?: boolean;
}) {
  return (
    <Link
      href={href}
      className={buttonVariants(outline ? "outline" : "primary")}
    >
      {children}
    </Link>
  );
}
export function Badge({ value }: { value: string }) {
  const style = ["ACTIVE", "VERIFIED", "IN_STOCK", "APPROVED"].includes(value)
    ? "good"
    : ["LOW_STOCK", "PENDING", "TEMPORARILY_CLOSED"].includes(value)
      ? "caution"
      : ["OUT_OF_STOCK", "REJECTED", "SUSPENDED"].includes(value)
        ? "danger"
        : "neutral";
  return (
    <span className={`trade-badge ${style}`}>
      {value.toLowerCase().replaceAll("_", " ")}
    </span>
  );
}
export function TradeImage({
  url,
  alt,
  variant = "thumb",
}: {
  url?: string | null;
  alt: string;
  variant?: "thumb" | "cover";
}) {
  return (
    <span className={`trade-image ${variant}`}>
      {url ? (
        <Image
          src={url}
          alt={alt}
          unoptimized
          fill
          sizes={
            variant === "cover" ? "(max-width: 700px) 100vw, 600px" : "72px"
          }
        />
      ) : (
        <Package aria-hidden="true" size={variant === "cover" ? 32 : 22} />
      )}
    </span>
  );
}
export function rupees(value: Prisma.Decimal | string) {
  const amount = typeof value === "string" ? value : value.toFixed();
  const negative = amount.startsWith("-");
  const [whole, decimal = "00"] = (negative ? amount.slice(1) : amount).split(
    ".",
  );
  return `${negative ? "−" : ""}₹${new Intl.NumberFormat("en-IN").format(BigInt(whole))}.${decimal.padEnd(2, "0").slice(0, 2)}`;
}
export function packageText(product: {
  baseUnit: string;
  unitQuantity: Prisma.Decimal;
  packagingType: string;
  unitsPerPackage: number;
}) {
  const units: Record<string, string> = {
    GRAM: "g",
    KILOGRAM: "kg",
    MILLILITER: "mL",
    LITER: "L",
  };
  return `${product.unitQuantity.toString()} ${units[product.baseUnit] ?? product.baseUnit.toLowerCase()} · ${product.packagingType.toLowerCase()} of ${product.unitsPerPackage}`;
}
export type Filter = {
  name: string;
  label: string;
  options: readonly (readonly [string, string])[];
};
export function Filters({
  query,
  filters = [],
  keep = [],
  placeholder = "Search by name",
  path,
}: {
  query: Query;
  filters?: Filter[];
  keep?: string[];
  placeholder?: string;
  path?: string;
}) {
  return (
    <form method="get" action={path} className="panel trade-filters">
      {keep.map(
        (key) =>
          queryValue(query, key) && (
            <input
              key={key}
              type="hidden"
              name={key}
              value={queryValue(query, key)}
            />
          ),
      )}
      <label>
        Search
        <DebouncedSearch
          query={queryValue(query, "q")}
          placeholder={placeholder}
          path={path}
        />
      </label>
      {filters.map((filter) => (
        <label key={filter.name}>
          {filter.label}
          <select
            name={filter.name}
            defaultValue={queryValue(query, filter.name)}
          >
            <option value="">All</option>
            {filter.options.map(([value, label]) => (
              <option key={value} value={value}>
                {label}
              </option>
            ))}
          </select>
        </label>
      ))}
      <button className={buttonVariants("outline")} type="submit">
        Apply filters
      </button>
      <Link href={path ?? "?"} className="trade-reset">
        Clear
      </Link>
    </form>
  );
}
export function PageLinks({
  result,
  query,
  path,
}: {
  result:
    | {
        page: number;
        pageSize: number;
        totalItems: number;
        totalPages: number;
      }
    | { page: number; hasNext: boolean };
  query: Query;
  path?: string;
}) {
  function url(page: number) {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(query))
      if (typeof value === "string" && key !== "page") params.set(key, value);
    params.set("page", String(page));
    return `${path ?? ""}?${params}`;
  }
  const counted = "totalItems" in result;
  const hasNext = counted ? result.page < result.totalPages : result.hasNext;
  if (counted ? !result.totalItems : result.page === 1 && !hasNext) return null;
  return (
    <nav aria-label="Pagination" className="trade-pagination">
      <span>
        {counted
          ? `${result.totalItems} results · Page ${result.page} of ${result.totalPages}`
          : `Page ${result.page}`}
      </span>
      {result.page > 1 && (
        <Cta href={url(result.page - 1)} outline>
          Previous
        </Cta>
      )}
      {hasNext && (
        <Cta href={url(result.page + 1)} outline>
          Next
        </Cta>
      )}
    </nav>
  );
}
export function Empty({ children }: { children: React.ReactNode }) {
  return <p className="panel trade-empty">{children}</p>;
}
export function Metrics({
  items,
}: {
  items: readonly (readonly [string, string | number])[];
}) {
  return (
    <div className="trade-metrics">
      {items.map(([label, value]) => (
        <section className="panel" key={label}>
          <h2>{label}</h2>
          <p className="metric">{value}</p>
        </section>
      ))}
    </div>
  );
}
export const enumOptions = (options: readonly string[]) =>
  options.map(
    (value) => [value, value.toLowerCase().replaceAll("_", " ")] as const,
  );
