import { db } from "@/lib/db";
import { z } from "zod";
import { coordinate } from "@/modules/stores/validation";

const search = z.object({
  latitude: coordinate(90),
  longitude: coordinate(180),
  radiusKm: z.number().positive().max(100),
  limit: z.number().int().min(1).max(100).default(20),
});
export function nearbyStores(input: z.input<typeof search>) {
  const { latitude, longitude, radiusKm, limit } = search.parse(input);
  return db.$queryRaw<
    { id: string; name: string; slug: string; distanceKm: number }[]
  >`
    SELECT * FROM public.gramsupply_nearby_stores(${longitude}::double precision, ${latitude}::double precision, ${radiusKm}::double precision, ${limit}::integer)`;
}
