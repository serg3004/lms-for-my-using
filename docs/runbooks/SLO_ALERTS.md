# SLO alerts runbook

## Service-level objectives

The rolling compliance window is 30 days. Only server failures (`5xx`) count as
availability failures; expected client responses (`4xx`) do not. Objectives are
measured from the bounded HTTP `route` label, not from logs or synthetic checks.

| Journey | Requests included | Availability | Latency objective |
| --- | --- | ---: | ---: |
| Login | `POST /api/v1/auth/login` | 99.9% | p95 <= 750 ms |
| Learner read | learner-facing `GET` course, lesson, assignment, progress and assessment/quiz routes | 99.9% | p95 <= 1 s |
| Assessment submit | `POST /api/v1/assessments/:id/attempts` | 99.5% | p95 <= 2 s |

The monthly error budgets are respectively 0.1%, 0.1%, and 0.5% of journey
requests. The Platform team owns these SLOs and their Prometheus rules. The
on-call Platform engineer is the first responder; page the Engineering Lead if
a critical alert is not acknowledged in 15 minutes, or if more than 25% of a
monthly budget is spent. Escalate confirmed data loss or security impact to the
Incident Commander immediately.

## Area thresholds (PR 604)

The three journeys above are measured from HTTP routes. The areas below have their own metrics (table in
[`OBSERVABILITY.md`](./OBSERVABILITY.md)) and alerts in the group `lms-area-alerts`. The thresholds were chosen by the
agent without production data (it has no access to the production metrics), from the code's own timings and the
existing journey objectives. They are provisional: after the first month of real values, the Platform team reviews each
one against the actual 95th percentile and changes it in the same file as the rule.

| Alert | Fires when | Severity | Why this value |
| --- | --- | --- | --- |
| `LmsOutboxBacklog` | oldest pending outbox event older than 120 s, or more than 500 pending, for 5 min | warning | The outbox polls every second and sends up to 50 events per poll, so a healthy queue is empty. 120 s is two orders of magnitude above normal and still earlier than a person notices a late message. 500 is ten full batches. |
| `LmsOutboxDeadEvents` | any outbox event is set aside for 5 min | warning | A set-aside event never moves by itself, so one is already work for a person. |
| `LmsMessageDeliveryFailing` | more than 20% of e-mail or Telegram attempts failed over 15 min, at least 5 failures, for 10 min | warning | A single bad address must not alert; the minimum of 5 failures and the 20% share remove that noise. `skipped` (no mailbox) is not a failure. |
| `LmsLongreadErrors` | more than 5% of chapter opens or completions ended with a server error over 10 min, at least 3 errors, for 10 min | warning | Opening a chapter is a learner read, whose journey objective is 99.9%. 5% is a clear break rather than a budget burn; the fast-burn alert on HTTP routes covers the slow case. |
| `LmsAssessmentCompletionErrors` | more than 2% of completed test attempts ended with a server error over 10 min, at least 2 errors, for 5 min | critical | A failed completion can lose a learner's answers. The submit journey allows 0.5% failures; 2% over a short window is four times that and pages sooner than the 30-day budget would. |
| `LmsReportSlow` | p95 build time of one report above 30 s for 15 min | warning | The histogram's top finite bucket is 60 s. Reports and PDFs are heavier than the 2 s submit objective; 30 s is the point where the browser or proxy request starts to time out. |

`rejected` outcomes (a 4xx answer) never count as failures in these alerts: they are the caller's mistake.

## Triage

1. Acknowledge the alert and open the SLO dashboard. Confirm that traffic is
   non-zero and inspect the affected journey, status codes and p95 latency.
2. Check API deploy events and correlate application logs/traces with a recent
   `X-Request-ID`. Never paste tokens or request bodies into the incident channel.
3. Compare PostgreSQL pool, Redis errors, S3 latency and queue depth. For a
   scrape failure, check `/api/v1/metrics` privately with its bearer token.
4. Roll back the latest deploy when timing and symptoms correlate. Otherwise
   reduce load or disable the failing dependency path using an approved
   operational control. Do not weaken authentication or tenant isolation.
5. Resolve only after the alert clears and both error ratio and latency remain
   healthy for 15 minutes. Record cause, budget spent and follow-up owner.

`LmsSloFastBurn` is a page: its threshold consumes roughly 2% of a 30-day error
budget in one hour if sustained. `LmsSloLatencyHigh` and `LmsSloNoTraffic` are
ticket/chat alerts during business hours unless they accompany user impact.

## Alert-routing drill

Run quarterly and after changing Alertmanager routing:

1. Notify the Platform on-call that this is a drill.
2. Add `infra/monitoring/prometheus/test-alert.rules.yml` to the Prometheus
   `rule_files`, reload Prometheus, and confirm `LmsAlertPipelineTest` reaches the
   expected receiver with its runbook link within five minutes.
3. Record timestamp, receiver and acknowledging engineer in the drill log.
4. Remove the test rule from `rule_files`, reload, and confirm the alert resolves.

The synthetic rule is intentionally separate from production rules so it cannot
fire merely by deploying this repository.
