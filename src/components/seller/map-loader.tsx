"use client";
import dynamic from "next/dynamic";
export const LocationMap = dynamic(() => import("./map"), {
  ssr: false,
  loading: () => (
    <div className="trade-map skeleton" aria-label="Loading map" />
  ),
});
