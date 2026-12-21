# Horizontal scalability

PostgreSQL coordinates authoritative writes and job claims across instances. Redis category metadata can be shared, and same-generation fill coalescing applies per process. Prometheus counters here are instance-local and reset at restart. Observe connection and queue usage before tuning instance concurrency. Hosted replica, failover and multi-instance load testing remain open.
