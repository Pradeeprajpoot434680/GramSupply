# Run GramSupply locally

Run these commands from the repository root. Use Node.js 22.12 or later, pnpm 10.18.3, and Docker with the Compose plugin. The monitoring stack uses Linux Docker host networking. The Next.js website and API share one process. The Expo app is a separate Android and iOS frontend that calls the same API.

## 1. Configure the app and start its services

Keep your existing `.env` and local data. In a fresh checkout, copy `.env.example` to `.env`, set `AUTH_SECRET` to the output of `openssl rand -hex 32`, and set `NEXTAUTH_URL=http://127.0.0.1:3001`. Keep the sample local storage and SMTP settings. To exercise COD, set `ENABLE_CASH_ON_DELIVERY=true`. Use `PAYMENT_PROVIDER=local` for simulated online checkout.

This checkout is configured for PostgreSQL on **55433**. The fresh-template default is **5432**. If you change the port, update `LOCAL_POSTGRES_PORT`, `DATABASE_URL`, and `DIRECT_URL` together.

```bash
pnpm install --frozen-lockfile
docker compose up -d --wait postgres object-storage mailpit
pnpm env:check
pnpm db:deploy
```

Seed only a local database where you want fictional demo records. Skip this step if your demo data is already present. The extra flags populate marketplace, checkout and delivery examples.

```bash
SEED_MODE=development SEED_LOCAL_MARKET_DEMO=true SEED_CHECKOUT_DEMO=true SEED_DELIVERY_DEMO=true pnpm db:seed
```

Use the sign-in details in [LOCAL-DEMO-CREDENTIALS.md](LOCAL-DEMO-CREDENTIALS.md).

### Optional Redis

Enable Redis if you want to exercise the catalog cache. Start the container and add `CACHE_PROVIDER=redis` and `REDIS_URL=redis://127.0.0.1:6379` to `.env`. Restart the app after editing the file.

```bash
docker compose --profile cache up -d --wait redis
docker compose exec redis redis-cli ping
```

## 2. Start monitoring and the website

Run this once to start monitoring and provision its local credentials. The metrics directory gives the node exporter a stable place to read backup metrics, including before the first backup.

```bash
mkdir -p .monitoring/backup
pnpm monitoring:up
pnpm monitoring:status
```

In **terminal 1**, start the website and API with monitoring enabled. Keep the port at **3001** so the bundled Prometheus and Blackbox configurations can find it.

```bash
export PERF_METRICS_ENABLED=true
export METRICS_SECRET="$(cat .monitoring/metrics-secret)"
export MONITOR_ACCESS_LOGS=true LOG_FORMAT=json
export OTEL_ENABLED=true OTEL_EXPORTER_OTLP_ENDPOINT=http://127.0.0.1:14318
export OTEL_EXPORTER_OTLP_PROTOCOL=http/json
export OTEL_TRACES_SAMPLER_ARG=1
pnpm dev --hostname 127.0.0.1 --port 3001 2>&1 | tee -a .monitoring/app.log
```

Open the [website](http://127.0.0.1:3001), [admin system health](http://127.0.0.1:3001/admin/system-health), or [Grafana](http://127.0.0.1:13000). Use Grafana username `admin` and the password in `.monitoring/grafana.env`. In the GramSupply folder, open the application, infrastructure, database and queues, logs, and backup dashboards. In Grafana Explore, select Loki for logs or Tempo for traces. Check Prometheus **Status → Targets** for scrape status. Alertmanager displays local alerts. External notification delivery requires separate configuration.

For a web-only session without monitoring, the startup command is `pnpm dev --hostname 127.0.0.1 --port 3001`.

## 3. Start the background worker and use local email

In **terminal 2**, start the worker. It processes the email outbox, checkout expiry, delivery jobs, storage cleanup, and reconciliation. The worker has no HTTP port.

```bash
pnpm worker:dev
```

On the website or in the app, sign in with the demo account password, then retrieve the email OTP from the [Mailpit inbox](http://127.0.0.1:8025). The app sends mail to Mailpit over SMTP on **1025**. If a code is delayed, check the worker terminal and the [admin jobs page](http://127.0.0.1:3001/admin/system-health/jobs).

Google OAuth is optional and uses the website. To enable it, supply `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET` in the root `.env`, register `http://127.0.0.1:3001/api/auth/callback/google` in Google Cloud for that exact local origin, and restart Next.js. Use a Google account linked to an existing GramSupply account.

## 4. Start Android or iOS

For a **physical phone** or **Android Studio emulator**, restart terminal 1 with `--hostname 0.0.0.0` in place of `--hostname 127.0.0.1`. Use a trusted private network when allowing phone access. For an iOS simulator on the same Mac as the API, loopback is sufficient.

Create `apps/mobile/.env.local` from `apps/mobile/.env.example` and set `EXPO_PUBLIC_API_URL` for your device.

| Client | `EXPO_PUBLIC_API_URL` |
| --- | --- |
| Android Studio emulator | `http://10.0.2.2:3001` |
| iOS Simulator on the API host | `http://127.0.0.1:3001` |
| Phone on the same Wi-Fi | `http://YOUR_COMPUTER_LAN_IP:3001` |

In **terminal 3**, start Metro, then scan the terminal QR code with an Expo client compatible with SDK 56, or press `a` for a running Android emulator or `i` for the iOS Simulator on macOS.

```bash
pnpm --filter @gramsupply/mobile start --port 8081
```

Opening port **8081** in a desktop browser can show an Expo JSON manifest. This is the mobile bundle endpoint. Open the website on **3001** and the mobile app through the Expo client. If a phone cannot connect, open `http://YOUR_COMPUTER_LAN_IP:3001/api/health` in its browser and check Wi-Fi and firewall access to **3001** and **8081**.

For a native development build, use `pnpm --filter @gramsupply/mobile android` with the Android SDK, or `pnpm --filter @gramsupply/mobile ios` on macOS with Xcode. [Mobile guide](apps/mobile/README.md)

## Port reference

These are configured host ports. Use `docker compose ps`, `pnpm monitoring:status`, and the Next.js and Expo terminal output to see what is currently listening.

| Service | Port | Where to connect |
| --- | --- | --- |
| Next.js website, admin and API | **3001** | [Website](http://127.0.0.1:3001) |
| Expo Metro | **8081** | Expo QR code, emulator or development client |
| PostgreSQL and PostGIS | **55433** in this checkout, **5432** by default | `DATABASE_URL` and `DIRECT_URL` |
| SeaweedFS S3-compatible object storage | **9000** | `LOCAL_STORAGE_ENDPOINT` |
| Mailpit SMTP | **1025** | `SMTP_HOST` and `SMTP_PORT` |
| Mailpit inbox | **8025** | [Inbox](http://127.0.0.1:8025) |
| Redis, optional | **6379** | `REDIS_URL` |
| Grafana | **13000** | [Dashboards](http://127.0.0.1:13000) |
| Loki | **13100** HTTP, **19095** gRPC | Grafana Explore and the log pipeline |
| Tempo | **13200** HTTP, **19096** gRPC | Grafana Explore and the trace pipeline |
| Tempo OTLP HTTP receiver | **14318** | Next.js trace export |
| Grafana Alloy | **12346** | [Log collector status](http://127.0.0.1:12346) |
| Prometheus | **19090** | [Targets and queries](http://127.0.0.1:19090/targets) |
| Alertmanager | **19093** | [Local alerts](http://127.0.0.1:19093) |
| Node Exporter | **19100** | Host and backup metrics for Prometheus |
| Blackbox Exporter | **19115** | Website liveness and readiness probes |
| Background worker and backup commands | None | Terminal and scheduled commands |

## Verify the stack

```bash
docker compose ps
pnpm monitoring:status
curl -fsS http://127.0.0.1:3001/api/health
curl -fsS http://127.0.0.1:3001/api/health/ready
pnpm monitoring:validate
pnpm monitoring:test
```

If **3001** is occupied, stop the old dev process before starting another. If you choose a different port, update `NEXTAUTH_URL`, the mobile API URL, Prometheus and Blackbox targets, and the smoke test origin. A blank Backup health dashboard is expected until the first monitored backup. [Monitoring guide](monitoring/README.md)

### Optional local backup

Use matching PostgreSQL client tools and configure `BACKUP_DATABASE_URL`, `BACKUP_DIR` and a private 64-hex-character `BACKUP_KEY_HEX`. During an authorized quiet window, drain writes and workers before running `pnpm backup:monitored --consistent-window`. Run `pnpm backup:list` and `pnpm backup:verify BACKUP_ID`. The monitored command updates the Grafana backup metrics. Restore rehearsals use separate empty recovery targets. [Backup runbook](docs/backup/BACKUP_ARCHITECTURE.md)

## Stop or restart

Press **Ctrl+C** in the Next.js, worker and Metro terminals. Then stop the containers.

```bash
pnpm monitoring:down
docker compose --profile cache stop
```

The stop commands preserve database, storage and monitoring volumes. For a normal restart, start the containers and reopen the three terminals. Apply migrations when they change. Seed again only when you want to load the demo fixtures.
