"use client";

import { mapTiles } from "@/config/client";

import { useEffect, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";

export default function LocationMap({
  lat,
  lng,
  onPick,
}: {
  lat: number;
  lng: number;
  onPick?: (lat: number, lng: number) => void;
}) {
  const element = useRef<HTMLDivElement>(null);
  const current = useRef<{ map: L.Map; marker: L.Marker } | null>(null);
  const callback = useRef(onPick);
  const initial = useRef({ lat, lng, interactive: !!onPick });
  useEffect(() => {
    callback.current = onPick;
  }, [onPick]);
  useEffect(() => {
    if (!element.current) return;
    const { lat, lng, interactive } = initial.current;
    const map = L.map(element.current, { scrollWheelZoom: false }).setView(
      [lat, lng],
      12,
    );
    L.tileLayer(mapTiles.url, {
      maxZoom: 19,
      attribution: mapTiles.attribution,
    }).addTo(map);
    const icon = L.divIcon({
      className: "trade-map-pin",
      iconSize: [30, 30],
      iconAnchor: [15, 30],
    });
    const marker = L.marker([lat, lng], {
      icon,
      draggable: interactive,
      title: "Store location",
      alt: "Store location",
    }).addTo(map);
    if (interactive) {
      map.on("click", (event: L.LeafletMouseEvent) =>
        callback.current?.(event.latlng.lat, event.latlng.lng),
      );
      marker.on("dragend", () => {
        const { lat, lng } = marker.getLatLng();
        callback.current?.(lat, lng);
      });
    }
    current.current = { map, marker };
    return () => {
      current.current = null;
      map.remove();
    };
  }, []);
  useEffect(() => {
    if (!current.current) return;
    current.current.marker.setLatLng([lat, lng]);
    if (!current.current.map.getBounds().contains([lat, lng]))
      current.current.map.panTo([lat, lng]);
  }, [lat, lng]);
  return (
    <div ref={element} className="trade-map" aria-label="Store location map" />
  );
}
