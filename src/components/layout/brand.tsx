import { Store } from "lucide-react";
import Link from "next/link";
import { site } from "@/config/site";

export function Brand({ href = "/" }: { href?: string }) {
  return (
    <Link href={href} className="brand">
      <span>
        <Store size={22} aria-hidden="true" />
      </span>
      {site.name}
    </Link>
  );
}
