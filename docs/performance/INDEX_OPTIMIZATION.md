# Index optimization

The additive cursor migration builds `Order(shopkeeperId, createdAt DESC, id DESC)` concurrently. Its migration contains only the concurrent index statement. If creation is interrupted, inspect `pg_index.indisvalid` and coordinate repair before recording the migration as applied.

Existing PostGIS and partial queue indexes were retained. Keep the old order index until hosted usage and write costs support a deliberate removal. Run `pnpm perf:plans` on the disposable fixture for measured plans.
