"use client";
import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";
export function DebouncedSearch({
  query,
  placeholder,
  path,
}: {
  query: string;
  placeholder: string;
  path?: string;
}) {
  const ref = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => () => clearTimeout(timer.current), []);
  useEffect(() => {
    if (ref.current && document.activeElement !== ref.current)
      ref.current.value = query;
  }, [query]);
  return (
    <input
      ref={ref}
      name="q"
      type="search"
      defaultValue={query}
      placeholder={placeholder}
      maxLength={150}
      onChange={(event) => {
        const form = event.currentTarget.form;
        if (!form) return;
        clearTimeout(timer.current);
        timer.current = setTimeout(() => {
          const params = new URLSearchParams();
          for (const [key, value] of new FormData(form))
            if (typeof value === "string" && value.trim())
              params.append(key, value.trim());
          router.replace(
            `${path ?? pathname}${params.size ? `?${params}` : ""}`,
            { scroll: false },
          );
        }, 400);
      }}
    />
  );
}
