# Redis caching

| key | data | lifetime | fallback |
|---|---|---|---|
| `gramsupply:<environment>:catalog-categories:v1:<revision>` | Active category ID, display name, slug, image URL and parent ID | 120 to 149 seconds | PostgreSQL recursive projection |

Redis is disabled by default. For local work, run `docker compose --profile cache up -d redis` and set `CACHE_PROVIDER=redis` plus `REDIS_URL=redis://127.0.0.1:6379`. Hosted applications may use `redis-rest` with an approved HTTPS endpoint and server-side token. Commands have a 150 ms deadline and failures trigger a short process-local bypass. Concurrent misses for the same generation share one fill. The optional Docker service uses bounded memory and evicts cached keys.
