# Cache invalidation

A PostgreSQL statement trigger replaces the category generation within the same transaction as writes. A rolled-back category edit leaves the generation unchanged. A refill racing a committed edit can finish under the old key, which new reads no longer address. TTL removes unused generations. Account, geography, pricing, inventory and financial decisions stay authoritative in PostgreSQL.
