import type { MetadataRoute } from "next";
import { site } from "@/config/site";
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: site.name,
    short_name: site.name,
    id: "/",
    start_url: "/",
    scope: "/",
    display: "standalone",
    description: "Wholesale marketplace for local shops.",
    background_color: "#f7faf7",
    theme_color: "#166534",
    icons: [
      { src: "/app-icon/192", sizes: "192x192", type: "image/png" },
      { src: "/app-icon/512", sizes: "512x512", type: "image/png" },
    ],
  };
}
