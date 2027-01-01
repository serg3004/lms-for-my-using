# Metrics and tracing

## Prometheus

The API exposes `GET /api/v1/metrics`. In production, `METRICS_BEARER_TOKEN`
(at least 32 characters) is mandatory and the scraper must send
`Authorization: Bearer <token>`. Keep the endpoint private at the network layer
as well. Local environments may omit the token.

Useful queries:

```promql
# Request rate
sum by (method, route) (rate(lms_http_requests_total[5m]))

# p95 latency
histogram_quantile(0.95, sum by (le, method, route) (rate(lms_http_request_duration_seconds_bucket[5m])))

# 5xx rate
sum(rate(lms_http_requests_total{status_code=~"5.."}[5m]))

# Prisma pool
prisma_pool_connections_open
prisma_pool_connections_busy

# Dependencies and security signals
rate(lms_redis_errors_total[5m])
rate(lms_rate_limit_rejects_total[5m])
rate(lms_auth_refresh_reuse_total[5m])
sum by (event) (rate(lms_auth_login_protection_total[15m]))
histogram_quantile(0.95, sum by (le, operation) (rate(lms_s3_operation_duration_seconds_bucket[5m])))
lms_queue_depth
```

### Metric table (PR 604)

Every `lms_*` metric defined in the API code has one row here, and every row here exists in the code. `scripts/observability-docs.test.mjs` compares the two in both directions. Default process metrics (`lms_process_*`, `lms_nodejs_*`) come from the library and are not listed. Labels are fixed words only: no ids, names, e-mails, texts or object keys.

| Area | Metric | Labels | Meaning |
| --- | --- | --- | --- |
| HTTP | `lms_http_requests_total` | method, route, status_code | Completed requests; `route` has ids replaced by `:id`. |
| HTTP | `lms_http_request_duration_seconds` | method, route, status_code | Request latency histogram. |
| Dependencies | `lms_redis_errors_total` | component | Failed Redis operations. |
| Dependencies | `lms_s3_operation_duration_seconds` | operation, outcome | S3 latency; no bucket or key. |
| Dependencies | `lms_s3_errors_total` | operation | S3 failures. |
| Security | `lms_rate_limit_rejects_total` | route, mode | Requests refused by the sensitive-route limiter. |
| Security | `lms_auth_refresh_reuse_total` | — | Invalid or reused refresh tokens. |
| Security | `lms_auth_login_protection_total` | event | Account locks, refused attempts, unlocks. |
| Background jobs | `lms_queue_depth` | queue, state | Jobs waiting or delayed. |
| Background jobs | `lms_background_jobs_total` | name, outcome | Job outcomes. |
| Background jobs | `lms_background_job_retry_exhausted_total` | name | Jobs that used all attempts. |
| Background jobs | `lms_password_reset_delivery_errors_total` | reason | Password-reset delivery failures. |
| Background jobs | `lms_checklist_session_reminder_delivery_errors_total` | reason | Checklist session reminder delivery failures. |
| Outbox (PR 604) | `lms_outbox_pending_events` | — | Events written but not yet handed to the queue; read from the table at each scrape. |
| Outbox (PR 604) | `lms_outbox_oldest_pending_age_seconds` | — | Age of the oldest pending event; 0 when nothing waits. |
| Outbox (PR 604) | `lms_outbox_publish_errors_total` | — | Failed polls and refused events; the events are retried. |
| Outbox (28.20) | `lms_outbox_dead_events` | — | Events set aside after the last attempt; alert when above 0. |
| Messages (PR 604) | `lms_notification_deliveries_total` | channel (email, telegram), outcome (sent, failed, skipped) | Messages sent to people. `skipped` is a person without a mailbox. |
| Longreads (PR 604) | `lms_longread_events_total` | event (published, chapter_opened, chapter_completed, mark_saved), outcome (ok, rejected, error) | Longread operations. `rejected` is a 4xx answer, `error` anything else. |
| Tests (PR 604) | `lms_assessment_attempts_total` | event (started, completed), outcome (ok, rejected, error) | Test attempts. `completed` with `error` means answers could not be checked or recorded. |
| Reports (PR 604) | `lms_report_build_duration_seconds` | report, outcome (success, error) | Time to build a report, export or PDF; `report` is a fixed name such as `course_report`. |
| Organization | `lms_org_department_tree_query_duration_seconds` | operation, outcome | Organization-tree query latency. |
| Organization | `lms_org_scope_resolution_duration_seconds` | operation, outcome | Manager scope resolution latency. |
| Organization | `lms_org_learning_target_resolution_duration_seconds` | outcome | Learning-target resolution latency. |
| Organization | `lms_org_report_query_duration_seconds` | report, outcome | Organization-aware report query latency. |
| Organization | `lms_org_import_rows_total` | kind, stage, outcome | Import rows accepted or rejected. |
| Organization | `lms_org_import_failures_total` | kind, stage, reason | Import failures. |
| Organization | `lms_org_reparent_conflicts_total` | reason | Rejected department moves. |

Areas without a metric, and why (explicit exceptions):

| Area | Why there is no metric |
| --- | --- |
| Longread search | The reader searches inside the chapter in the browser. No server request exists, so there is nothing to count. If search moves to the server, add `search` to `lms_longread_events_total` in the same PR. |
| Notifications inside the app | `NotificationsService` only stores rows in the database. Delivery to a person happens through e-mail or Telegram, and those are counted in `lms_notification_deliveries_total`. |
| Migrations | Checked at release by `databaseClean` and `databaseUpgrade` in the release gate, not at runtime. |

### Sign-in protection (PR 493)

`lms_auth_login_protection_total{event}` counts account locks (`locked`), sign-ins refused during a lock (`blocked`)
and manual unlocks (`unlocked`). It has no account or address labels. A sudden rise of `locked` or `blocked` means
password guessing against several accounts: look at the audit entries `user.login_locked`, not at the metric. An
administrator sets the limits (default 5 wrong passwords in 15 minutes, lock 15 minutes) on the "Security" page.

### Organization structure

The org-structure domain publishes latency histograms for tree reads, manager
scope resolution, learning-target resolution and reports, plus import-row,
import-failure and reparent-conflict counters:

```promql
histogram_quantile(0.95, sum by (le, operation) (rate(lms_org_department_tree_query_duration_seconds_bucket[5m])))
histogram_quantile(0.95, sum by (le, operation) (rate(lms_org_scope_resolution_duration_seconds_bucket[5m])))
histogram_quantile(0.95, sum by (le) (rate(lms_org_learning_target_resolution_duration_seconds_bucket[5m])))
histogram_quantile(0.95, sum by (le, report) (rate(lms_org_report_query_duration_seconds_bucket[5m])))
sum by (kind, stage, outcome) (rate(lms_org_import_rows_total[5m]))
sum by (kind, stage, reason) (rate(lms_org_import_failures_total[5m]))
sum by (reason) (rate(lms_org_reparent_conflicts_total[5m]))
```

Diagnostics use the events `org_reparent_failed`, `org_import_failed`, and
`org_scope_resolution_failed`. Their reason, operation, kind and stage fields
are bounded application values. Do not add IDs,
names, codes, filenames, raw CSV, preview hashes/tokens, request bodies or raw
error messages to either metric labels or these diagnostic records.

Labels are deliberately bounded. HTTP query strings, UUID/numeric path values,
tenant/user identifiers, request IDs, S3 buckets/object keys, SQL and job data
are never metric labels. Job `name` must remain an application-defined constant.

## OpenTelemetry traces

Set `OTEL_EXPORTER_OTLP_ENDPOINT` to enable the OTLP/HTTP exporter and optionally
set `OTEL_SERVICE_NAME` (default `lms-api`). Standard OpenTelemetry exporter
variables, including headers, are honored by the exporter. Auto-instrumentation
covers HTTP, Prisma/PostgreSQL, Redis/ioredis, AWS SDK and BullMQ. The metrics
scrape endpoint and filesystem calls are excluded to avoid noise and secrets.

Do not configure request bodies, HTTP headers, SQL parameters, job payloads or
S3 object keys as custom span attributes. Correlate application logs and traces
using the existing validated `X-Request-ID` telemetry context.

## SLOs, alerts and dashboard

Prometheus recording/alerting rules live in
`infra/monitoring/prometheus/slo.rules.yml`. Load that file in Prometheus and
route its `critical` and `warning` severities through Alertmanager. Import
`infra/monitoring/grafana/lms-slo-dashboard.json` into Grafana. The objectives,
ownership, escalation policy, triage steps and opt-in alert-routing drill are in
`docs/runbooks/SLO_ALERTS.md`.

## Известные инциденты деплоя

**2026-08-10 — crash-loop API на Railway после мержа PR #577 (observability).**
Причина: `METRICS_BEARER_TOKEN` стал обязательным в production (`apps/api/src/config/env.ts`),
но не был добавлен в переменные окружения сервиса `api` на Railway.
`loadApiEnv()` кидал ошибку при каждом старте — контейнер уходил в CRASHED.

Исправлено добавлением `METRICS_BEARER_TOKEN` (32+ символов) в Railway dashboard
сервиса `api` (без изменений кода).

**Вывод на будущее:** при добавлении новой обязательной production-переменной в
`env.ts` — сразу проверять/добавлять её в Railway для всех окружений, иначе
следующий деплой уйдёт в crash-loop.
