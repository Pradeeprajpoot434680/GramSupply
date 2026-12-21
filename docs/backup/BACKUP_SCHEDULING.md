# Backup Scheduling

Configure a dedicated recovery host with an independently monitored schedule. Use a single job lock, start after workers and writes have drained, and invoke `pnpm backup:monitored --consistent-window` for the local adapter. Persist both the bundle root and monitoring files. For hosted backups, configure the provider’s schedules and retain verification results from each scheduled run. Conduct a recurring combined drill on isolated targets.
