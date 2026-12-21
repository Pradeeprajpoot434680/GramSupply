# Performance audit

| Area | Finding | Change |
|---|---|---|
| Marketplace listing pages | Page and total queries executed the same eligibility and search joins | Materialize matched IDs once and derive both page and counts |
| Bookkeeping for categories | Two reads built each category list and authorization shared its caller | One recursive projection, optional generation-keyed Redis, authoritative media check |
| Order history | Offset pages get more expensive at depth | Opt-in signed keyset cursor with a matching index |
| Operational evidence | Earlier benchmark covered three sequential public requests | Added fictional volume, query plans, bounded k6 profiles and request instrumentation |

Existing per-resource authorization, PostGIS eligibility, queue leases, server-authoritative checkout and financial invariants were regression-tested. Local measurements do not establish host capacity. [Final report](FINAL_PERFORMANCE_REPORT.md)

## Initial p95 engineering targets

| Endpoint | Target |
|---|---:|
| Cached category or public catalog | 150 ms |
| Product detail | 250 ms |
| Search and nearby discovery | 400 ms |
| Cart retrieval | 300 ms |
| Add to cart | 400 ms |
| Checkout validation | 700 ms |
| Order history | 400 ms |
| Delivery location | 300 ms |
| Admin summary | 1,000 ms |

The aggregate k6 target uses 750 ms for the local read mix. Individual targets require their own route-specific measurements with network and rendering boundaries documented.
