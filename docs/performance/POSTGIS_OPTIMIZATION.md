# PostGIS optimization

Marketplace uses the persisted owned address and radius. The existing eligible-store SQL function validates account and business status, applies `ST_DWithin` in metres against the indexed geography, then calculates exact distances for ranking. The query plan harness measures both the actual function and the indexable predicate. The predicate plan omits role and verification joins included by the real function. [Geospatial search](../GEOSPATIAL_SEARCH.md)
