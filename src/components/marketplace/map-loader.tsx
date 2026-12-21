"use client";
import dynamic from "next/dynamic";
export const DiscoveryMap = dynamic(() => import("./map"), {
  ssr: false,
  loading: () => (
    <div className="trade-map skeleton" aria-label="Loading map" />
  ),
});
