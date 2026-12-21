# N+1 optimization

Marketplace lists select IDs for a whole page and hydrate them in one Prisma call with bounded relation loading. Categories use one recursive SQL projection. Existing checkout, delivery and financial mutations retain domain locks and per-item writes where effects differ. A complete per-route query count baseline remains open.
