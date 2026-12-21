# Pagination

Use `GET /api/orders/mine?cursor=start&pageSize=20` for order summaries and pass the returned `nextCursor` on the next request while preserving filters. A null cursor means the last page. The cursor binds the buyer and filter state, uses creation time and ID for deterministic ties, and caps pages at 50. Existing URLs without `cursor` retain the original response shape and offset behavior.
