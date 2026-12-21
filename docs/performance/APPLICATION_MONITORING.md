# Application monitoring

| Signal | Source | Scope |
|---|---|---|
| Request ID | Existing private API response header | Request correlation |
| Handler duration | Server-Timing and optional histogram | Marketplace, order history, checkout confirmation and scheduled endpoint |
| Slow API warning | `PERF_LOG_SLOW=true`, 500 ms threshold | Fixed operation name, request ID and elapsed time |
| Sampled spans | Opt-in Node.js tracing | Fixed group and status |
| Job health | Existing job history and dead-letter view | Queue outcomes and operational investigation |

No request bodies, user IDs, geographic coordinates or arbitrary paths are used as metric labels.
