# Railway Deploy Guide

> **Статус:** `CURRENT`
>
> **Назначение:** описать current repository deployment model для Railway без исторических public-API assumptions.
>
> **Проверено по `main`:** `bd602622a4647f825cf5f5bc3bf10f663940c0a5` (2026-08-09).

## 1. Текущая topology

### Web

**Статус:** `IMPLEMENTED` для repository config, `LIVE-VERIFY` для фактического deployment.

- Web service является публичной точкой входа.
- Nginx проксирует `/api/` во внутренний Railway API service.
- Current nginx upstream: `api.railway.internal:3000`.

### API

**Статус:** `IMPLEMENTED`

- API service должен оставаться private внутри Railway private network.
- Public Networking для API не является current repository recommendation.
- Historical direct public API URLs и manual public port fixes считаются `HISTORICAL` и не должны использоваться как current runbook.

**Правило для ИИ-агента:** `MUST NOT` включать Public Networking для API без отдельной owner/ops задачи.

---

## 2. Порты

Railway предоставляет runtime `PORT`. Current API env loader использует его как `API_PORT`, если `API_PORT` явно не задан.

### Railway

Не требуется вручную задавать:

```text
API_PORT=3000
```

только ради Railway routing.

### Internal API port

Repository/nginx contract использует API port `3000` внутри private network. Это не означает, что нужно создавать public API port 3000.

---

## 3. API startup

С PR 387 сборки API и web сначала компилируют `@lms/shared`: типизированная политика медиа используется во время
выполнения. Production export ссылается на `dist`, development export медиаполитики — на TypeScript source для
Vite/Vitest. При ручной сборке используйте package scripts, а не отдельный вызов `nest build`/`vite build` без
сборки зависимостей. Новой переменной среды и миграции для PR 387 нет.

Web image включает актуальный `infra/nginx/security-headers.conf`: HTTPS media/images/storage connect,
только канонические YouTube/Vimeo frame origins, прежние script/object/frame-ancestor restrictions. Для
реального воспроизведения storage должен поддерживать Range/206, а для multipart — настроенный CORS/ETag.
Это проверяется на целевом окружении отдельно от успешной сборки. Внешние плееры не требуют публичного API.

Current `apps/api/railway.json` запускает:

```text
prisma migrate deploy
```

перед запуском API process.

Следовательно deployment flow включает automatic migration application на startup.

**Важно:** это не означает автоматический rollback database schema при rollback application image. Migration rollback требует отдельного migration/data plan.

---

## 4. Health checks

Canonical endpoints:

```text
/api/v1/health/live
/api/v1/health/ready
```

Railway API healthcheck использует:

```text
/api/v1/health/ready
```

### Semantics

- `/health/live` — process liveness, без dependency checks.
- `/health/ready` — readiness DB + configured Redis + configured storage.
- `/health` — compatibility readiness alias.

**Правило:** `200 ready` не является доказательством полной production compliance, если optional dependency возвращает `disabled`.

---

## 5. Required production configuration

Canonical inventory — `.env.production.example` + current env validation.

### Core

Требуются current production values для:

- `DATABASE_URL`;
- `FRONTEND_URL`;
- `JWT_SECRET`;
- `NODE_ENV=production`;
- `TRUST_PROXY`.

Регистрация новых организаций без входа закрыта по умолчанию (этап 28.17). `PUBLIC_ORGANIZATION_REGISTRATION` переменной `api` задавать не нужно; значение `open` снова открывает `POST /organizations/register`.

### Redis

Preferred production mode — configured Redis. Решение владельца (DEC-INFRA-001, 2026-10-25): Redis обязателен; без него recurring-джобы (в т.ч. напоминания чек-листов) не исполняются. Нужны сервис Redis в Railway и `REDIS_URL` у `api`.

Для крупных выгрузок по тестам нужен consumer очереди фоновых задач. Запустите существующий
worker командой `pnpm --filter @lms/api jobs:worker` с теми же `REDIS_URL` и
`BACKGROUND_JOBS_QUEUE`, что у API. Если consumer уже запущен с
`BACKGROUND_JOBS_RUN_WORKER=true`, отдельный worker для выгрузок не нужен.

Если Redis отсутствует, production startup допускается только через explicit emergency flag:

```text
ALLOW_IN_MEMORY_RATE_LIMIT=true
```

Это degraded per-process rate limiting, а не эквивалент distributed Redis protection.

### Email (Resend)

Решение владельца (DEC-MAIL-001, 2026-10-25): провайдер — Resend. У `api` задаются `RESEND_API_KEY` и `MAIL_FROM` (адрес на домене, подтверждённом в Resend, например `LMS <no-reply@your-domain>`). При обеих переменных письма сброса пароля и сессий наблюдения уходят напрямую через Resend; без них работают webhook-переменные `PASSWORD_RESET_DELIVERY_URL` и `CHECKLIST_SESSION_REMINDER_DELIVERY_URL` или безопасный no-op. Без своего домена вместо Resend можно использовать обычный ящик по SMTP (PR 342): `SMTP_HOST` (например `smtp.yandex.ru`), `SMTP_PORT` (465 — TLS, 587 — STARTTLS), `SMTP_USER`, `SMTP_PASS` (пароль приложения, не пароль от ящика) и при необходимости `MAIL_FROM` (по умолчанию `SMTP_USER`). Resend приоритетнее, если заданы оба варианта.

**SMTP на Railway не работает** на тарифах Free/Trial/Hobby (исходящие порты 25/465/587 закрыты, симптом — `Password reset delivery failed (timeout)`; только Pro и выше). Поэтому временный вариант без своего домена — Brevo по HTTPS (решение владельца 2026-11-21, DEC-MAIL-001): `BREVO_API_KEY` (ключ в Brevo: SMTP & API → API Keys) и `MAIL_FROM` (адрес отправителя, подтверждённый в Brevo, например `LMS <you@gmail.com>`). Порядок выбора: Resend → Brevo → SMTP. Письма с адреса Gmail могут попадать в Спам; со своим доменом переключиться на Resend. Проверено 2026-11-21: письмо сброса пароля через Brevo доходит (`LIVE-VERIFIED`); `SMTP_*` на Railway больше не нужны и могут быть удалены, а пароль приложения Gmail заменён или отозван. Живая доставка `[НЕ ПРОВЕРЕНО]` до настройки переменных.

### Telegram (отправка приглашений и паролей, PR 503)

Бот создаёт владелец у @BotFather. У `api` задаются `TELEGRAM_BOT_TOKEN` (секрет, в чат и репозиторий не попадает), `TELEGRAM_BOT_USERNAME` (без `@`), `TELEGRAM_WEBHOOK_SECRET` (случайная строка 32+ знаков; Telegram присылает её в заголовке `X-Telegram-Bot-Api-Secret-Token`), `FRONTEND_URL` (адрес сайта для ссылок в сообщениях); необязательно `TELEGRAM_DAILY_LIMIT` (по умолчанию 300 сообщений в сутки на организацию). Вебхук регистрируется один раз после выкладки: `curl -sS "https://api.telegram.org/bot$TELEGRAM_BOT_TOKEN/setWebhook" --data-urlencode "url=https://<адрес api>/telegram/webhook" --data-urlencode "secret_token=$TELEGRAM_WEBHOOK_SECRET" --data-urlencode 'allowed_updates=["message"]'`. Администратор организации включает канал в настройках функций. Без токена отправка отвечает 409 «Telegram is not configured». В логах и аудите нет текста сообщений, ссылок и паролей; при утечке токена его перевыпускают у @BotFather и обновляют переменную. Реальная проверка владельцем описана в `docs/product/future/OWNER_CHECKS.md`.

**AI-помощник (PR 560).** Переменная `AI_PROVIDER` у `api`: `off` (по умолчанию) или `test` (только вне рабочего окружения). Реальный поставщик пока не подключён, ключ `AI_API_KEY` зарезервирован и нигде не выводится. Пока `off`, экран «AI-помощник» в админке сохраняет настройки, а запросы отвечают «AI не подключён».

### Storage

Storage configuration — S3-compatible и provider-neutral.

Не считать обязательным конкретный provider. Current production example допускает/рекомендует S3-compatible providers such as Cloudflare R2 or AWS S3; self-hosted MinIO остаётся compatible option.

`S3_FILE_ORIGIN` is required when the browser cannot reach `S3_ENDPOINT` (an internal Railway address such as `minio.railway.internal`): set it to the public https address of the storage (for the MinIO service the public domain whose target port is 9000). Without it signed picture links point to the internal address, pictures do not open for people, and the API writes a warning on start. Since PR 634 the same address is used for the links by which the browser uploads the parts of a large file (video over 8 MiB) straight to the storage, so an internal address there broke video upload; the storage must answer `PUT` with CORS and expose `ETag` (MinIO does by default). On a stand without a malware scanner set `MALWARE_SCANNER_MODE=builtin` for longread files (see `STORAGE_PLAN.md`); the production Railway project has the `malware-scanner` service and does not need it.

---

## 6. Demo seed

Не использовать historical command:

```text
node dist/scripts/seed.js
```

Current repository предоставляет guarded admin demo-seed workflow через package scripts/documentation.

Перед любым apply использовать `docs/runbooks/ADMIN_DEMO_SEED.md` как current source и соблюдать его dry-run/apply guards.

**Правило:** production seed никогда не запускать только потому, что старый deploy guide его предлагал.

---

## 7. Storage/network validation after deploy

Repository config может подтвердить intended architecture, но actual deployment имеет статус `LIVE-VERIFY`.

После deployment проверять fresh evidence для:

- Web public availability;
- `/api/` proxy через Web;
- API internal readiness;
- Redis availability;
- storage provider/bucket/CORS;
- malware scanner availability;
- Sentry/alerting;
- current domains.

Не использовать старые Railway URLs как бессрочное evidence.

---

## 8. Rollback

### Application rollback

Railway/application rollback может вернуть предыдущую application revision/image.

### Database rollback

Database schema/data rollback — отдельная задача.

`prisma migrate deploy` применяет forward migrations; repository не гарантирует автоматический reverse migration.

Перед risky migration нужно иметь:

- compatibility plan;
- backup/restore plan;
- explicit rollback/forward-fix strategy.

См. `docs/runbooks/MIGRATION_BACKUP_POLICY.md`.

---

## 9. Staging

**Current documented state:** `NO-SEPARATE-RAILWAY-STAGING`.

Repository policy сейчас не определяет отдельный Railway staging environment.

GitHub Actions environment/workflow с названием `staging` не является доказательством отдельного Railway staging deployment.

Создание отдельного staging — `OWNER-DECISION` / ops task.

---

## 10. Что считается historical

Следующие инструкции больше не current guidance:

- direct public API URL как normal topology;
- включение Railway Public Networking для API;
- ручной Public Networking port `3000` для API;
- обязательный Railway `API_PORT=3000`;
- безусловное утверждение `production storage = MinIO`;
- `node dist/scripts/seed.js`;
- rollback application image как достаточный DB rollback.

---

## 11. Правила для ИИ-агента

1. `MUST` использовать private API topology как current repository model.
2. `MUST NOT` включать API Public Networking без отдельной задачи.
3. `MUST` учитывать Railway `PORT -> API_PORT` mapping.
4. `MUST` считать `prisma migrate deploy` частью current API startup.
5. `MUST` использовать `/api/v1/health/ready` как deploy readiness probe.
6. `MUST NOT` выбирать S3 provider без live evidence/owner decision.
7. `MUST NOT` запускать historical seed command.
8. Любое actual Railway/provider state = `LIVE-VERIFY`.

## Связанные документы

- `infra/railway/README.md`
- `docs/runbooks/DEPLOY_FOUNDATION.md`
- `docs/runbooks/MIGRATION_BACKUP_POLICY.md`
- `docs/contracts/STORAGE_UPLOAD_STATUS.md`
- `docs/quality/READINESS_AND_SECURITY_GATES.md`
