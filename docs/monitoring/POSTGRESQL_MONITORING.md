# PostgreSQL monitoring

Bounded, read-only app scrapes report database probe state, connection count and lock waiters. They emit neither statements nor account details. A standalone pg_exporter and pg_stat_statements collection remain open.
