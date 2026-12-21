# Background job performance

Existing email and storage consumers claim bounded batches from PostgreSQL using partial due indexes and leases. Job history records duration and retry outcomes. The full reliability suite covers lease reclaim and stale update fencing. Large-backlog and hosted scheduler throughput measurements remain open. [Reliability audit](../reliability/FAULT_TOLERANCE_AUDIT.md)
