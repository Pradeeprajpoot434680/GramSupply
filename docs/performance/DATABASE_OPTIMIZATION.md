# Database optimization

Marketplace product paging builds one matched row set for totals and selected IDs. It loads the requested page through the existing shopper projection. The resulting totals and ID selection share a statement snapshot. The later details read can still observe a concurrent edit. Category metadata uses one recursive projection without Redis. The order cursor reads a compact summary and a single look-ahead row. See [database consistency](../database/DATABASE_CONSISTENCY_AUDIT.md).
