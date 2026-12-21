CREATE FUNCTION public.gramsupply_delivery_km(from_lat double precision, from_lng double precision, to_lat double precision, to_lng double precision)
RETURNS double precision
LANGUAGE sql IMMUTABLE STRICT SET search_path = pg_catalog, public, extensions AS $$
  SELECT ST_Distance(
    ST_SetSRID(ST_MakePoint(from_lng,from_lat),4326)::geography,
    ST_SetSRID(ST_MakePoint(to_lng,to_lat),4326)::geography
  ) / 1000.0;
$$;
