# Readiness and Security Gates

> **Статус:** `CURRENT` semantics / verification procedure.
>
> **Rule:** repository configuration, executed checks, merge enforcement and live environment state are distinct evidence levels. Current workflow/ruleset names must be re-read when they matter; this document does not freeze them as eternal inventory.

## Evidence levels

- `CONFIGURED` — a check/probe exists in current code/config.
- `EXECUTED` — the relevant check actually ran for a specific SHA.
- `PASSED` — that run completed successfully.
- `MERGE-ENFORCED` — fresh repository settings show that merge requires the relevant checks.
- `LIVE-VERIFIED` — external runtime/provider state was freshly verified for the target environment.
- `LIVE-VERIFY` — repository state alone cannot prove the claim.

Do not call a check blocking based only on configuration or execution.

## Runtime health/readiness

The API exposes liveness and readiness endpoints. Current controller/service code owns their exact paths/payloads.

Readiness evaluates configured dependencies such as database, Redis and S3-compatible storage. A dependency may be intentionally disabled by configuration; technical readiness in such a mode does not prove production/security compliance.

On failed required dependency, the public readiness contract uses the canonical API error layer. Internal dependency exception messages must not be treated as public API fields.

## Repository CI/security

CodeQL skips only `apps/e2e/mockup-reference/` (`.github/codeql/codeql-config.yml`): it is a static demo page of the mockup that is never built or deployed; the exclusion is removed together with the folder after stage 27.

Workflow implementation is owned by `.github/workflows/ci.yml` and `.github/workflows/codeql.yml`. The current CI chain includes documentation consistency together with security, lint/typecheck/tests/build and other configured repository gates; exact job topology must be read from the workflow when making a current claim.

Browser E2E runs as three parallel Playwright shards and Visual regression as two; every shard executes a distinct part of the same test set (Playwright `--shard`), none is skipped, and `Checks` requires all shards to succeed. Failure artifacts carry the shard number in their name.

Browser E2E, Accessibility and Visual regression run in the official pinned image `mcr.microsoft.com/playwright:v<version>-noble` (`container:` in `.github/workflows/ci.yml`, PR 471): the browser build and system fonts come with the image, so there is no apt step and no browser cache. `@playwright/test` is pinned to an exact version in `package.json` and `apps/e2e/package.json`, and `scripts/check-playwright-image.mjs` (run in `Quality & security`) fails when an image tag differs from it; to update Playwright change the version and every image tag in one pull request and regenerate the visual baselines with the `Update visual regression baselines` workflow (it generates in the same image). Dependabot bumps only the package version, so its Playwright pull request fails this check by design until the image tags are changed too (2026-11-18: Dependabot #1044 was replaced by one pull request that moved the package and the image to 1.65.1). Jobs with `services: postgres` reach the database by the service name (`postgres:5432`), not `127.0.0.1`. Rollback: restore the previous `ci.yml` steps (`scripts/install-playwright-deps.sh`, removed in PR 471, is in git history).

Documentation-only pull requests: the `changes` job lists the files of the pull request and `scripts/ci-docs-only.sh` returns `true` only when every path is on a closed allowlist of descriptive Markdown files (`docs/**/*.md`, root `README.md`, `AGENTS.md`, `CLAUDE.md`, the listed component `README.md`/`SMOKE.md` files and `.github/*.md`). Then the heavy jobs (`Tests`, `Database tests`, `Storage with MinIO`, `Build`, `Browser E2E`, `Accessibility`, `Visual regression`, `Сверка с эталоном`, `Container security`) are skipped. `Quality & security` (secret scan, audit, lint, typecheck, documentation consistency and generated-docs checks) always runs, and `Checks` accepts `skipped` for the heavy jobs only when `docs_only` is `true`. `Quality & security` also runs `pnpm nginx:test` (`scripts/nginx-routing.test.mjs`): `/api/` in `infra/nginx/nginx.conf` must be a `^~` location, otherwise an API address ending in `.png` or `.jpg` (test pictures) is served as a static file and never reaches the API. `Storage with MinIO` (PR 626) starts a real MinIO container and runs `apps/api/scripts/storage-minio-check.mjs`: a picture is saved through the internal address and its signed link is opened on a different host name of the same MinIO, as the browser does on Railway (`S3_ENDPOINT` internal, `S3_FILE_ORIGIN` public); the job also starts Postgres, applies the migrations, seeds the demo data, starts the API against the same MinIO and runs `scripts/assessment-smoke.mjs --images --delete` (PR 632): the sample test with ten question types and two pictures is created and taken through the API, and the picture links are opened; the job is required by `Checks`. PR 634 adds a step to the same job: `scripts/longread-files-smoke.mjs --stub-scanner --delete` creates a longread and, through the API, the database and MinIO, uploads pictures of every format, audio, a small video and an attachment through the API and a 50 MB video in parts straight to MinIO (the part links must point to `S3_FILE_ORIGIN`), waits for the status "available" via a stub scanner (the same contract as `services/malware-scanner`: acknowledge, then call the API back, with an "infected" case), opens every signed link as the browser does, asks for a range of the video (206), and checks the refusals (a program, a file over 50 MB, a program under a picture name) and a learner's access (403). PR 642 adds one more step to the same job: `scripts/longread-smoke.mjs --media --stub-scanner --delete` runs the whole life of a longread through the real API, database and MinIO (a photo through the API, a 9 MB video in parts straight to MinIO, an exercise, a «Continue» condition, publishing, assigning, an employee reading it and being stopped by the condition until the exercise is answered, analytics, deleting). `Quality & security` also checks in `pnpm nginx:test` that longread file addresses are not taken by the static-files expression. Any other path (including `docs/**/*.html`, `docs/**/*.json`, workflows, scripts, code), an empty or failed diff, or a push to `main` runs the full CI. The classifier is covered by `scripts/ci-docs-only.test.sh`, which runs in `Quality & security`.

The job `Сверка с эталоном` (stage 28.0, `apps/e2e/parity-tests/`, started by `pnpm test:parity`) compares the app with the reference artifact «Управление обучением» on the demo data of the reference (`admin:mockup-seed`, organization `learnspace-demo`): the composition of every screen, its look in three sizes and four theme modes, the 60 windows, the four languages, and the pages and menu items each role has. It runs in the same pinned Playwright image as Browser E2E on its own database, in two halves side by side (`Сверка с эталоном (1/2)` and `(2/2)`, `--shard`, about 10 minutes each), `Checks` requires both, and it is skipped only for documentation-only pull requests. `apps/e2e/parity-tests/data/known-gaps.json` lists every gap that exists today with the plan step that closes it; the job fails on a new gap and on a gap that is fixed but still listed, so the list goes down together with the work. `pnpm parity:update` rewrites the list and `apps/e2e/parity-tests/PARITY_REPORT.md` (the acceptance table) after each plan step; `pnpm parity:report:check` in the job fails when the report differs from the list. Rollback: remove the job and its line in the `Checks` needs and loop in `ci.yml`.

The step `Code size ratchet` in the `quality` job (stage 28.29.1, `scripts/code-health.mjs`, started by `pnpm code-health:check`) keeps the code from growing past six rules: a file of at most 300 lines, a function of at most 60 lines, at most 15 branches and 5 parameters per function, nesting no deeper than 4, and repeated code (runs of 10 meaningful lines that appear twice or more) that does not grow. It measures the code of `apps/web/src`, `apps/api/src`, `apps/api/scripts`, `apps/e2e/fixtures`, `packages/shared/src` and `scripts`, without tests, translation data and generated files. A new file must keep to the rules. An old file that already breaks them is listed once with its size in `scripts/code-health-baseline.json` and may only get smaller. When a file is cleaned up, `pnpm code-health:update` lowers or removes its entry (it never adds or loosens one); `pnpm code-health:report` prints the current state. Rollback: remove the step in `ci.yml`.

`ci.yml` also accepts `workflow_dispatch`. It is started by `update-visual-baselines.yml` after the bot commits regenerated visual baselines, because a push made with `GITHUB_TOKEN` does not start pull-request runs; the dispatched run reports the required `Checks` on that commit and always runs the full set (the docs-only skip applies to pull requests only).

Browser E2E starts the API with `E2E_ACCOUNT_RATE_LIMIT_FACTOR=5` (stage 27.9): the per-account sign-in budgets (5 a minute, 10 per 15 minutes, 20 per hour) are multiplied for the demo administrator who signs in from many specs of one shard; the address and global limits are unchanged, and `env.ts` refuses the variable unless `NODE_ENV=test`, so it cannot be set in production. Rollback: remove the variable from the `e2e` job in `ci.yml`.

The parity run «Сверка с эталоном» starts the API with `LMS_FIXED_NOW=2026-12-15T09:00:00Z` (stage 28.2): the home page and the analytics rows then use the clock the reference was shot with; `env.ts` refuses the variable unless `NODE_ENV=test`, so production always uses the real clock. Rollback: remove the variable from `playwright.parity.config.ts`.

Each Browser E2E shard has a 25-minute overall budget, including dependency installation and Playwright browser setup. This job budget does not change individual test timeouts, retries or the test set; an incomplete browser run does not satisfy the gate.

CI runs unit tests (with coverage and script checks) and database tests (migrations plus API database integration tests) as two parallel jobs; the aggregate `Checks` job requires both, so the executed test set is unchanged. The container build and Trivy scan depend only on the application build and run in parallel with the other jobs; `Checks` still requires them. Jobs that run Playwright cache the downloaded browser by operating system, architecture and Playwright version; system packages are still installed on every run, and a cache miss installs the browser as before.

Documentation consistency is invoked through `pnpm docs:consistency:test`; generated drift and docs-impact enforcement remain inside that chain.

Docs-impact has one narrow exception: a pull request authored by `dependabot[bot]` whose changed files are only `package.json`, `pnpm-lock.yaml` or `.github/workflows/*.yml` is treated as `reviewed-no-change` (dependency update by Dependabot) without a `Docs-Impact:` line. Any other changed file, or any other author, still requires a manual documentation target or the explicit line. Security, audit, Trivy and test gates are not affected.

### Mockup rules (PR 626 follow-up, reworked in PR 643)

The reference for screens is the single artifact «Управление обучением»; the references of the test editor and the longread editor are archived in `apps/e2e/mockup-reference/archive/` and their specs (`apps/e2e/tests/archive/`) are excluded from the Playwright run by `testIgnore` in `apps/e2e/playwright.config.ts`. The step `Mockup rules are not weakened` in `Quality & security` runs `scripts/check-mockup-rules.mjs origin/<base>` on pull requests and fails when a rule or a checked screen of `apps/e2e/mockup-reference/admin-rules.json` is removed, postponed to a later PR, or `currentPr` is lowered, so a change cannot get a green CI by switching a rule off. Rules may only be added or moved earlier. The same step closes the folder `apps/e2e/mockup-reference/` for new kinds of files: a pull request may add only snapshots (`NN-module/...png`, `app/...png`), the data files, the `*.md` specifications and `mockup.html` of `admin-app/`, `INDEX.md` and `admin-rules.json`; anything else fails (the folder and its CodeQL exclusion are removed after stage 27). Rollback: remove the step from `ci.yml`.

### Code hygiene (PR 610)

- **RU** · `pnpm security:hygiene` блокирует небезопасные вызовы Prisma, обход очистки HTML и запросы из серверного кода по непроверенным адресам. Для каждого нарушения указаны файл, строка и исправление. Исключение действует на одно выражение до даты пересмотра. В PR эталон проверяется относительно целевой ветки и может только сокращаться.
- **EN** · `pnpm security:hygiene` blocks unsafe Prisma calls, HTML sanitization bypasses and server-side requests to unchecked addresses. Each finding identifies the file, line and fix. An exception covers one expression through its review date. CI compares the inventory with the target branch and permits only removals.
- **KK** · `pnpm security:hygiene` қауіпсіз емес Prisma шақыруларын, HTML тазалауын айналып өтуді және тексерілмеген мекенжайларға сервер сұрауларын бұғаттайды. Әр бұзушылық үшін файл, жол және түзету тәсілі көрсетіледі. Ерекшелік қайта қарау күніне дейін бір өрнекке қолданылады. CI эталонды мақсатты тармақпен салыстырып, тек жоюға рұқсат береді.
- **ZH** · `pnpm security:hygiene` 阻止不安全的 Prisma 调用、绕过 HTML 清理的操作，以及向未校验地址发起的服务端请求。每个发现都标明文件、行号和修复方法。每条例外仅适用于一个表达式，有效至复审日期。CI 将清单与目标分支比较，仅允许删除例外。

### Dependency audit semantics

The blocking decision for npm advisories is made by `scripts/check-dependency-audit.mjs`, not by the exit code of `pnpm audit` (which is non-zero for any finding). HIGH/CRITICAL advisories fail the gate unless covered by an unexpired entry in `audit-exceptions.json`; an expired entry lapses and the advisory blocks again. Fixable advisories are handled with `pnpm.overrides` in the root `package.json`; advisories without a fix need a time-boxed exception. `audit-exceptions.json` applies only to `pnpm audit`, not to Trivy or other scanners.

Current exceptions: `GHSA-fc5q-39xc-vjpf` (picomatch `<=4.0.7` ReDoS on repeated extglobs, published 2026-11-18, no patched release, build/test tooling only, expires 2026-12-31), `GHSA-vfj7-8cjw-p6xm` (braces, no patched release). The zod advisory `GHSA-mrhx-c7xc-m3w5` (`<4.6.6`, unbounded issue allocation on huge arrays) is fixed by the zod 4 migration (PR 472, 2026-11-18): its audit exception and the Trivy waiver `CVE-2023-54404` are removed and Dependabot no longer ignores zod majors. Dependabot also runs a grouped `security-updates` group (see `.github/dependabot.yml`) that opens one PR as soon as GitHub publishes an advisory; it requires "Dependabot security updates" to be enabled in the repository settings.

### Trivy semantics

When the current workflow uses `--ignore-unfixed`, unfixed findings are excluded from its blocking result. Security-waiver behavior must be described according to the current validator/workflow and must not be generalized to unrelated scanners. An expired Trivy waiver is not applied (it is dropped from the generated ignorefile with a warning), so Trivy itself blocks if the finding is still present.

## Merge enforcement

`MERGE-ENFORCED` is always a live GitHub setting. Before asserting it:

1. read the active ruleset/branch policy applying to `main`;
2. record the required check contexts and strict/up-to-date behavior;
3. bind the observation to date/time and, when relevant, the repository SHA;
4. keep that observation in dated evidence rather than turning the current names into a permanent Markdown contract.

The DOC-12 final audit records the fresh ruleset read-back used to close the documentation remediation series.

## Production readiness

The following remain `LIVE-VERIFY` unless fresh external evidence exists:

- Redis availability/topology;
- S3-compatible provider/bucket/CORS/lifecycle;
- malware scanner availability;
- Railway services/domains/deployment state;
- alert/Sentry delivery;
- backups/PITR/restore readiness;
- production smoke and rollback evidence.

Repository code/config proves intended/implemented behavior, not current production state.

## Checklist workplace-training production gates (PR 308)

`docs/archive/completed-plans/CHECKLIST_WORKPLACE_TRAINING_IMPLEMENTATION_PLAN.md`'s PR 308 requires each
of its listed production gates to be confirmed by actual verification, not left "unknown" when
prior work already confirmed it. Fresh Railway read-back (`serg3004/lms-for-my-using`, project
`reasonable-reprieve`, environment `production`, services `api`/`web`/`minio`/`malware-scanner`,
2026-09-25) found:

- **Redis / background worker -- `LIVE-VERIFIED`, and the answer is negative.** The production
  `api` service has no `REDIS_URL` variable at all (`ALLOW_IN_MEMORY_RATE_LIMIT` is set instead,
  the only way the app's own `env.ts` startup validation would have allowed it to boot without
  one). `BackgroundJobsModule`'s provider factory (`apps/api/src/modules/background-jobs/
  background-jobs.module.ts`) is unconditional: `process.env['REDIS_URL'] ? new
  BullMqBackgroundJobBackend(...) : new DisabledBackgroundJobBackend()` -- no other code path
  exists. **This means every recurring background job is currently inert in production**,
  including the pre-existing `ChecklistDeadlineWorker` (predates this module) and the new
  `ChecklistSessionReminderWorker` (PR 291): `DisabledBackgroundJobBackend.upsertRecurring()`
  silently no-ops (the scan job never gets scheduled) and `.enqueue()` throws
  `ServiceUnavailableException`. The plan's own PR 308 bullet assumed this gate was "already
  confirmed" via the pre-existing worker; that assumption does not hold for the live deployment as
  of this check. Separately, and independently blocking, neither delivery webhook the checklist
  reminder or password-reset flow needs (`CHECKLIST_SESSION_REMINDER_DELIVERY_URL`,
  `PASSWORD_RESET_DELIVERY_URL`) is configured either -- both are documented as a valid no-op when
  absent, so even with Redis this would not yet send real email. Provisioning a Redis service and
  the delivery webhook is an infrastructure change outside a documentation PR's scope; flagged here
  for an explicit owner decision rather than silently left undiscovered.
- **Object storage + CORS/presigned upload/download -- partially `LIVE-VERIFIED`.** The `minio`
  service is `live` with a persistent 5GB volume and a successful latest deployment; the `api` and
  `malware-scanner` services both carry matching `S3_*` variables. Direct outbound HTTP from this
  sandbox is proxy-restricted (cannot fetch the bucket's actual CORS policy or exercise a real
  presigned upload/download round-trip), so the specific CORS configuration and a live
  upload/download smoke test remain `LIVE-VERIFY`.
- **Mail provider/SLA -- `LIVE-VERIFIED`, and it is unconfigured.** See the Redis bullet above:
  both delivery webhook URLs are absent from the production `api` service's variables, which the
  code treats as an intentional no-op rather than a startup failure. No SLA exists to evaluate
  because no provider is wired up.
- **Обновление (PR 337, 2026-10-25).** Владелец решил: Redis обязателен, почта через Resend. В код добавлена прямая отправка через Resend (`RESEND_API_KEY`, `MAIL_FROM`) для сброса пароля и писем по сессиям. Redis-сервис добавлен в Railway 2026-10-25 (`REDIS_URL`, `BACKGROUND_JOBS_RUN_WORKER=true` у `api`; деплой `SUCCESS`, соединения `api` → Redis:6379 видны в network-flow) -- `LIVE-VERIFIED` подключение. Для случая без своего домена в PR 342 добавлен SMTP обычного ящика (`SMTP_HOST`/`SMTP_USER`/`SMTP_PASS`). Ключ Resend ещё не задан -- `[НЕ ПРОВЕРЕНО]`: живая доставка письма и выполнение первого due-напоминания.
- **Обновление (2026-11-21).** Живая проверка Gmail SMTP на Railway провалилась (timeout: на Free/Trial/Hobby исходящий SMTP отключён) -- `LIVE-VERIFIED` отказ. Владелец выбрал временный HTTPS-провайдер Brevo (`BREVO_API_KEY` + `MAIL_FROM`), позже Resend со своим доменом. Проверено 2026-11-21 (`LIVE-VERIFIED`): письмо сброса пароля через Brevo пришло на настоящий адрес, вход с новым паролем выполнен; письмо о назначенной проверке (сессии) тоже пришло, подтверждено владельцем 2026-11-21 (`LIVE-VERIFIED`); напоминание по расписанию `[НЕ ПРОВЕРЕНО]`.
- **Geolocation retention/legal policy -- not a gap to close here.** Already tracked as an
  explicit open owner decision, `docs/status/OPEN_DECISIONS.md` DEC-CHKS-002: retention/deletion
  is deliberately unimplemented pending an owner decision on period/mechanism, documented as a
  release blocker for a future dedicated retention feature, not for this module's own PRs.
- **Production-like load/latency -- deferred, not an obligation.** `docs/status/
  OPEN_DECISIONS.md`'s "Deferred, не open decisions" section already states the load-test release
  gate is deferred until a concrete target (dataset, latency/error thresholds, environment) exists;
  PR 308 does not introduce a new obligation here.
- **Observability/alerts -- partially `CONFIGURED`.** A checklist-specific Prometheus counter
  exists (`lms_checklist_session_reminder_delivery_errors_total`,
  `apps/api/src/common/observability/metrics.ts`) alongside the generic metrics endpoint (gated by
  `METRICS_BEARER_TOKEN`, present in production). Whether this metric is actually wired to a live
  alert (Sentry/PagerDuty threshold) requires access to that alerting platform, not just repository
  config, and remains `LIVE-VERIFY`.

## Release interpretation

A production/pilot decision must bind evidence to an exact SHA and target environment. Use [`../runbooks/RELEASE_GATE.md`](../runbooks/RELEASE_GATE.md) and [`../runbooks/PILOT_CHECKLIST.md`](../runbooks/PILOT_CHECKLIST.md). Old GO/smoke records cannot be reused for a newer SHA/environment.

## AI rules

1. Distinguish configured, executed, passed, merge-enforced and live-verified.
2. Do not assert protected/required-check state without fresh GitHub read-back.
3. Do not infer live provider state from repository config.
4. Do not extend one tool's waiver semantics to another security tool.
5. Bind volatile claims to fresh evidence instead of maintaining a manual inventory here.

## Related docs

- [`../contracts/RATE_LIMIT_FAILURE_POLICY.md`](../contracts/RATE_LIMIT_FAILURE_POLICY.md)
- [`../evidence/audits/CI_AUDIT_BASELINE.md`](../evidence/audits/CI_AUDIT_BASELINE.md)
- [`../evidence/audits/DOC_12_FINAL_INTEGRITY_AUDIT_2026-08-27.md`](../evidence/audits/DOC_12_FINAL_INTEGRITY_AUDIT_2026-08-27.md)
