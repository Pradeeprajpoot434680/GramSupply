# Performance architecture

```mermaid
flowchart TD
  App[Next.js web and mobile API] --> DB[(PostgreSQL authoritative reads and writes)]
  App --> Rev[Committed category generation]
  Rev --> Cache[Optional Redis category projection]
  Cache --> DB
  App --> Metrics[Local authorized metrics and optional Node.js traces]
  Scheduler[Existing local or hosted scheduler] --> DB
```

Authenticated APIs retain private response headers. Redis is optional and stores only shared display metadata. Compare local workloads with the same fixture, request mix and application configuration.
