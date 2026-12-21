"use client";

import { mapTiles } from "@/config/client";
import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
export type MapStore = {
  id: string;
  name: string;
  slug: string;
  latitude: number;
  longitude: number;
  distanceKm: number;
  open: boolean;
};
export default function DiscoveryMap({
  latitude,
  longitude,
  radius,
  stores,
}: {
  latitude: number;
  longitude: number;
  radius: number;
  stores: MapStore[];
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    const center: L.LatLngTuple = [latitude, longitude];
    const map = L.map(ref.current, { scrollWheelZoom: false }).setView(
      center,
      12,
    );
    L.tileLayer(mapTiles.url, {
      maxZoom: 19,
      attribution: mapTiles.attribution,
    }).addTo(map);
    const circle = L.circle(center, {
      radius: radius * 1000,
      color: "#15803d",
      fillOpacity: 0.09,
    }).addTo(map);
    map.fitBounds(circle.getBounds(), { padding: [20, 20] });
    L.circleMarker(center, {
      radius: 8,
      color: "#fff",
      fillColor: "#1d4ed8",
      fillOpacity: 1,
      weight: 3,
    })
      .addTo(map)
      .bindTooltip("Your delivery location");
    for (const store of stores) {
      const popup = document.createElement("div");
      const link = document.createElement("a");
      link.href = `/shopkeeper/stores/${encodeURIComponent(store.slug)}`;
      link.textContent = "Browse store";
      const title = document.createElement("strong");
      title.textContent = store.name;
      const distance = document.createElement("p");
      distance.textContent = `${store.distanceKm.toFixed(1)} km away`;
      popup.append(title, distance, link);
      L.marker([store.latitude, store.longitude], {
        alt: store.name,
        title: store.name,
        icon: L.divIcon({
          className: `trade-map-pin${store.open ? "" : " market-map-closed"}`,
          iconSize: [30, 30],
          iconAnchor: [15, 30],
        }),
      })
        .addTo(map)
        .bindPopup(popup);
    }
    return () => {
      map.remove();
    };
  }, [latitude, longitude, radius, stores]);
  return (
    <div
      className="trade-map market-map"
      ref={ref}
      aria-label="Map of nearby wholesale stores"
    />
  );
}
