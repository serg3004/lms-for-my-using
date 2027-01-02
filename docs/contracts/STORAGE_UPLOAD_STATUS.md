# Storage Upload Status

> **Статус:** `CURRENT`
>
> **Назначение:** разделить подтверждённый storage/upload implementation contract и external production state, которое требует live verification.
>
> **Проверено по `main`:** `7c2710335b6a1f840c9d412ab5ac270cb76e4fae` (2026-08-22).

## 1. Status model

- `IMPLEMENTED` — подтверждено current repository code/config/tests.
- `CONFIGURED` — repository содержит configuration surface.
- `LIVE-VERIFY` — provider/runtime state требует external evidence.
- `HISTORICAL` — старое состояние или migration note, не current fact.

**Правило для ИИ-агента:** наличие code/config не является доказательством, что live provider/scanner/scheduler реально настроены и работают.

---

## 2. Storage contract

**Статус:** `IMPLEMENTED`

Current storage architecture — S3-compatible и provider-neutral.

Основные свойства:

- private object storage;
- opaque tenant/material-scoped object keys;
- authorized download path;
- short-lived presigned download URLs;
- buffered upload;
- multipart upload;
- quarantine/malware-scan flow;
- delete/cleanup tooling;
- storage readiness check.

Конкретный production provider не является частью implementation fact.

### Аудит методов `UploadService`

В таблице `implemented` означает, что метод выполняет реальную операцию через AWS SDK либо формирует реальный storage key. `stub` означает placeholder без рабочей операции, `missing` — требуемой операции в сервисе нет.

| Метод | Статус | Фактическое поведение |
| --- | --- | --- |
| `isConfigured` | `implemented` | Сообщает, создан ли S3 client из полного набора обязательных настроек. |
| `checkReadiness` | `implemented` | Выполняет `HeadBucket`; возвращает `disabled`, только когда storage не настроен. |
| `uploadMaterialFile` | `implemented` | Загружает buffered material в tenant-scoped quarantine key через `PutObject`. |
| `createMaterialObjectKey` | `implemented` | Создаёт opaque tenant/material-scoped normal key. |
| `uploadChecklistItemPhoto` | `implemented` | Загружает validated photo в tenant/instance/item-scoped key через `PutObject`. |
| `uploadChecklistCover` | `implemented` | Загружает validated cover листа в tenant/checklist-scoped key `checklist-covers/` через `PutObject`; ключ наружу не отдаётся, чтение через `getInlinePresignedUrl`. |
| `uploadCourseCover` | `implemented` | Этап 28.4: загружает validated картинку-обложку курса в tenant/course-scoped key `course-covers/` через `PutObject`; ключ наружу не отдаётся, чтение через `GET /courses/:id/cover/file` с теми же правами, что чтение курса. |
| `uploadWorkFile` | `implemented` | Этап 28.5: загружает validated файл практической работы в tenant/person-scoped key `work-submissions/` через `PutObject`; ключ наружу не отдаётся, чтение через `GET /work-submissions/:id/file` автором и проверяющим. |
| `copyChecklistCover` | `implemented` | Копирует cover листа в новый key целевого листа (`CopyObject`) при копировании листа; общий ключ у двух листов не используется. |
| `uploadChecklistSheetPhoto` | `implemented` | PR 421: загружает validated дополнительное фото листа (до 6 на лист) в tenant/checklist-scoped key `checklist-photos/` через `PutObject`; ключ наружу не отдаётся, чтение через `GET /checklists/:id/photos/:photoId/file` с правами как у обложки. |
| `copyChecklistSheetPhoto` | `implemented` | PR 421: копирует дополнительное фото в новый key целевого листа (`CopyObject`) при копировании листа; общий ключ у двух листов не используется. |
| `uploadChecklistVoiceNote` | `implemented` | PR 509: загружает голосовую запись к комментарию ответа (`audio/webm`, `audio/ogg`, `audio/mp4`, проверка по содержимому, до 4 МиБ) в tenant/check-scoped key `checklist-voice/` через `PutObject`; ключ наружу не отдаётся, чтение через `GET /checklist-instances/:instanceId/voice-notes/:noteId/file` с правами как у фото ответа. |
| `uploadOrganizationLogo` | `implemented` | Загружает validated logo в tenant-scoped branding key через `PutObject`. |
| `uploadOrganizationBackground` | `implemented` | PR 617: загружает validated фон стартовой страницы (PNG, JPEG или WebP) в tenant-scoped key `organizations/<org>/start-backgrounds/<uuid>` через `PutObject`; ключ наружу не отдаётся, адрес выдаётся через `getInlinePresignedUrl` (`GET /organizations/start-pages` без входа и `GET /organizations/:id/theme` для администратора); старый файл и файлы при сбросе оформления удаляются через `deleteObject`. |
| `uploadUserPhoto` | `implemented` | PR 496: загружает validated фото профиля (JPEG, PNG или WebP до 1 МБ) (уже перекодированное sharp: полное WebP до 1024 px и миниатюра 128×128) в tenant/user-scoped key `organizations/<org>/users/<user>/photo/<full|thumb>-<uuid>` через `PutObject`; ключ наружу не отдаётся, чтение через `GET /users/:id/photo[?size=thumb]` (проверка прав и ETag), старое фото удаляется через `deleteObject`. |
| `getInlinePresignedUrl` | `implemented` | Выдаёт presigned `GetObject` для inline display с TTL не более 300 секунд. |
| `getObjectStream` | `implemented` | Передаёт объект потоком через сервисный S3-клиент после проверки ожидаемого размера. |
| `createQuarantineObjectKey` | `implemented` | Создаёт opaque tenant/material-scoped quarantine key. |
| `createMultipartUpload` | `implemented` | Создаёт S3 multipart upload и требует `UploadId` в ответе. |
| `getMultipartPartUrl` | `implemented` | Выдаёт presigned `UploadPart` URL с TTL не более 900 секунд. PR 634: ссылка подписывается клиентом для browser-reachable адреса (`S3_FILE_ORIGIN`, если задан), как ссылка на скачивание: браузер сам делает `PUT` части, на внутренний `S3_ENDPOINT` он не доходил. |
| `completeMultipartUpload` | `implemented` | Завершает multipart upload, поддерживает безопасный retry через `HeadObject` и возвращает фактический размер. |
| `abortMultipartUpload` | `implemented` | Отменяет multipart upload через S3. |
| `listMultipartUploads` | `implemented` | Постранично перечисляет незавершённые uploads под ограниченным prefix. |
| `promoteQuarantinedObject` | `implemented` | Копирует clean object из quarantine в normal prefix и удаляет quarantine copy. |
| `getPresignedUrl` | `implemented` | Выдаёт binary-safe attachment URL с безопасным именем и TTL не более 300 секунд. |
| `listObjects` | `implemented` | Постранично перечисляет objects под заданным prefix для lifecycle cleanup. |
| `deleteObject` | `implemented` | Удаляет object через `DeleteObject`. |

Таблица фиксирует перечисленные операции; полный актуальный состав методов определяется `UploadService`, без ручного счётчика. Код `UploadService` разнесён по трём файлам (наследование, публичные методы прежние): подключение и операции с объектом в `object-storage.ts`, многочастная загрузка в `multipart-storage.ts`, имена ключей и загрузки в `upload.service.ts`. Отдельного upload controller нет намеренно: storage используется из domain controllers (materials, checklists, organization branding), где применяются auth/scope/role guards и validation.

### Аудит upload orchestration

| Операция | Статус | Фактическое поведение |
| --- | --- | --- |
| Buffered material upload | `implemented` | 8 MiB server-buffer limit, metadata/content/archive validation, quarantine и scan dispatch. |
| Multipart initiate/complete/abort | `implemented` | DB-backed tenant/material-owned session, 8 MiB parts, 24-hour expiry, ordered ETags и actual-size check. |
| Expired multipart cleanup | `implemented` | Dry-run по умолчанию; keyset pagination читает по 100 sessions, execute aborts с concurrency 5 и marks DB session aborted; отдельная ошибка остаётся pending для retry и не останавливает batch. |
| Malware scan dispatch/callback | `implemented` | Authenticated callback, bounded dispatch timeout, clean promotion only on a verdict. A scanner that does not answer is asked again for 24 hours while the file stays in quarantine (without a job queue the upload is rejected at once). |
| Upload upkeep | `implemented` | Job `materials.upload-upkeep` every 5 minutes: rejects expired uploads and checks and deletes their objects, repeats unanswered checks, aborts abandoned multipart uploads. |
| Orphan object cleanup | `implemented` | Сверяет normal/quarantine objects с DB references; dry-run по умолчанию. |
| Automatic cleanup scheduling | `partial` | Worker сам убирает просроченные и брошенные загрузки (`materials.upload-upkeep`) и повторяет неудачное удаление (`storage.delete-object`). Лишние объекты материалов администратор сверяет и удаляет на экране «Фоновые задачи»; по расписанию они не удаляются. |
| Reconciliation on screen | `implemented` | Объекты материалов своей организации против записей: лишние и пропавшие; удаление с подтверждением и записью в журнале. |
| Live provider/CORS/scanner verification | `missing` | Не может быть реализовано repository code: требуется deployment evidence. |

Детальный план закрытия deployment-зависимых пунктов, inventory env и оценка приведены в [`STORAGE_PLAN.md`](../runbooks/STORAGE_PLAN.md).

---

## 3. Download contract

**Статус:** `IMPLEMENTED`

Material download проходит через authorized application route и только затем выдаёт presigned URL.

Current presign TTL ограничен максимумом 300 секунд.

Download response forced как attachment / binary-safe content handling.

**LIVE-VERIFY:** фактическая browser accessibility URL зависит от live provider/network/CORS/origin configuration.

**Лимит тела запроса на веб-входе (2026-11-02):** загрузка файлов идёт через прокси `/api/` веб-сервиса; в `infra/nginx/nginx.conf` для него задан `client_max_body_size 9m` (8 МБ лимит API плюс служебные данные multipart). Раньше действовал лимит nginx по умолчанию 1 МБ: файл больше 1 МБ (например, PNG 1,2 МБ) получал 413 до API и интерфейс показывал общую ошибку, а маленький JPEG проходил. Форматы JPEG, PNG, GIF и WEBP принимаются API одинаково, различается только размер.

**Срок загрузки файла (PR 432, 2026-11-06):** загрузка фото листа на медленной мобильной сети обрывалась на клиенте через 30 секунд (`REQUEST_TIMEOUT_MS`), в логах веб-входа это запрос `POST /checklists/:id/photos` с кодом 499, а API ничего не видел, потому что тело запроса ещё не дошло. Теперь запрос с `FormData` ждёт до 180 секунд (`UPLOAD_TIMEOUT_MS`), `infra/nginx/nginx.conf` для `/api/` держит `client_body_timeout`, `proxy_send_timeout` и `proxy_read_timeout` по 120 секунд, а при сбое интерфейс пишет понятную фразу на языке пользователя и предлагает «Повторить» с тем же файлом. Маршрут фото листа пишет в лог API три шага со временем (получен, сохранён в хранилище, записан в базу).

**Картинки в интерфейсе (PR 400):** браузер не обращается к хранилищу напрямую. Обложка листа и фото критериев читаются API (`GET /checklists/:id/cover/file`, `GET /checklist-instances/:instanceId/items/:itemId/photo/file`, права как у подписанных ссылок) и показываются клиентом через `blob:` ссылку, поэтому картинка работает при любом адресе хранилища (в том числе внутреннем) и без публичного домена хранилища. Политика безопасности страницы не меняется.

---

## 4. Buffered upload

**Статус:** `IMPLEMENTED`

Buffered upload endpoint предназначен для файлов до 8 MiB.

Этот path выполняет server-side validation, включая content/magic-byte/archive checks, применимые к buffered file.

Overall material upload validation допускает больший общий размер; для больших файлов используется multipart path.

---

## 5. Multipart upload

**Статус:** `IMPLEMENTED`

Current multipart flow:

1. создаёт quarantine object/key;
2. выдаёт presigned upload parts;
3. использует 8 MiB part size;
4. завершает multipart upload по ETags;
5. поддерживает abort;
6. проверяет фактический object size после completion;
7. не делает object available до malware verdict.

### Web behavior

Current Web upload helper автоматически выбирает:

- `<= 8 MiB` → buffered upload;
- `> 8 MiB` → direct multipart upload.

Это current end-to-end client behavior, а не backend-only capability.

---

## 6. Malware/quarantine flow

**Статус:** `IMPLEMENTED` для code integration; `LIVE-VERIFY` для scanner service.

Binary upload начинает lifecycle в quarantine state.

Current integration включает:

- scanner dispatch;
- timeout/deadline;
- authenticated callback;
- clean promotion в normal material prefix;
- infected/error/timeout rejection;
- quarantine cleanup on failure;
- fail-closed behavior.

Секрет ответа сканера сравнивается за постоянное время по SHA-256 обоих значений (этап 28.17).

Если scanner URL/callback secret отсутствуют, binary upload не становится available: material остаётся/reaches rejected state и quarantine object удаляется according current flow.

### Live scanner

Repository не доказывает:

- какой scanner provider/service используется;
- что scanner сейчас reachable;
- что callback secret deployed correctly;
- fresh clean/infected end-to-end result.

Это `LIVE-VERIFY`.

---

## 7. Storage configuration

Canonical env inventory — `.env.production.example` + current env validation.

### Required configured-storage fields

S3-compatible configuration использует endpoint/bucket/access key/secret key и связанные options.

### `S3_FILE_ORIGIN`

`S3_FILE_ORIGIN` — optional dedicated signed-download origin, а не обязательный provider parameter. Исключение: если `S3_ENDPOINT` внутренний (`*.internal`) и браузер его не видит, подписанные ссылки на картинки ведут на внутренний адрес и не открываются; тогда `S3_FILE_ORIGIN` нужно задать публичным https-адресом хранилища, иначе API пишет предупреждение при старте.

### Provider

Current production documentation не должна утверждать без evidence:

```text
production = MinIO
```

Compatible options включают provider-neutral S3 implementations, например R2/AWS S3, а self-hosted MinIO остаётся одним из вариантов.

**Agent rule:** `DO NOT ASSUME` provider.

---

## 8. Readiness semantics

**Статус:** `IMPLEMENTED`

Если storage configured, readiness выполняет bucket-level health check.

Если storage не configured, readiness может возвращать:

```text
storage: disabled
```

и technical readiness может оставаться 200.

**Важно:** `storage: disabled` не доказывает production readiness file-upload capability.

---

## 9. Cleanup tooling

**Статус:** `IMPLEMENTED` scripts / `LIVE-VERIFY` scheduling.

Current API package содержит cleanup commands для:

- orphan storage cleanup;
- multipart cleanup.

Наличие script не доказывает, что production scheduler/cron реально запускает его.

Live scheduling, last run, orphan counts и cleanup history — `LIVE-VERIFY`.

---

## 10. Delete semantics

**Статус:** `IMPLEMENTED`

Material/file deletion удаляет associated normal/quarantine objects и очищает metadata according current service behavior.

S3-compatible object deletion может быть idempotent на object layer, но full DB+object operation не следует описывать как строго атомарную distributed transaction.

Operational failure handling должно оцениваться по current service/tests, а не по одному свойству S3 `DeleteObject`.

---

## 11. CORS / direct multipart provider requirements

Direct multipart browser upload требует provider-side CORS, включая разрешённый `PUT` и доступ к ETag response headers according client flow.

Repository documentation/config может описывать требование, но фактический bucket CORS — `LIVE-VERIFY`.

PR 590: анимации лонгрида. Новые типы файлов: `image/svg+xml` (`.svg`, до 1 МиБ) и Lottie `application/json` (`.json`, до 1 МиБ). SVG
отклоняется (не переписывается), если в нём есть DOCTYPE/сущности, инструкции обработки, `script`, `foreignObject`, встроенные
документы, обработчики событий или любой адрес (`href`, `src`, `url()`), который ведёт не внутрь файла (`#id`) и не является
встроенной картинкой; читатель показывает SVG только через `<img>`, где скрипты не выполняются. Lottie отклоняется при выражениях,
внешних файлах и шрифтах, более 300 слоях, стороне больше 4096 px, частоте больше 120 кадров/с и вложенности глубже 64. Короткое
видео-петля (MP4/WebM, до 15 секунд) проверяется в редакторе до загрузки; сервер проверяет только контейнер. Lottie плеер читает
файл через `fetch`, поэтому, как и шрифты, ему нужен CORS на чтение для origin сайта (`LIVE-VERIFY`); без него читатель увидит
«Не удалось показать анимацию». GIF, WebP, APNG и SVG загружаются через `<img>` и CORS не требуют.

PR 602 использует presigned GET для скачивания медиа главы. Если браузер не может прочитать ответ, LMS запрашивает поток через свой API для файлов, которые уже проверены сканером и входят в доступную часть главы закреплённой версии. Вариант через API проверяет права читателя и возвращается с `private, no-store`.

PR 557: шрифты WOFF2/WOFF лонгрида (до 2 МБ) браузер читает через `@font-face` по краткоживущему адресу файла. Шрифт — единственный
тип, которому нужен CORS на чтение: bucket должен разрешать `GET` для origin сайта (`Access-Control-Allow-Origin`). Без этого
шрифт не загрузится, текст останется системным шрифтом (ошибки для читателя нет). Это тоже `LIVE-VERIFY`.

---

## 12. Historical data / backfill

Legacy storage transition/backfill steps являются migration plan/history, а не автоматическим доказательством, что production historical rows/bucket полностью reconciled.

Если backfill завершён, status должен иметь fresh evidence:

- timestamp;
- run/deployment reference;
- affected counts;
- verification result.

Без этого completion = `LIVE-VERIFY`.

---

## 13. Backup/recovery

Storage recovery требует согласования database metadata и object storage.

Repository не доказывает actual production backup/restore state для DB+bucket.

Fresh backup/PITR/object recovery evidence относится к `LIVE-VERIFY` и `docs/runbooks/MIGRATION_BACKUP_POLICY.md`.

---

## 14. Production readiness checklist

Для утверждения `storage production-ready` нужно отдельно подтвердить:

- [ ] provider/bucket configured;
- [ ] credentials valid;
- [ ] bucket CORS supports current browser multipart flow;
- [ ] presigned download origin reachable;
- [ ] scanner configured and callback works;
- [ ] clean/infected flows verified;
- [ ] cleanup scheduling exists;
- [ ] upload/download/delete smoke passed;
- [ ] recovery/backup expectations accepted.

Repository implementation закрывает code contract, но не автоматически эти live items.

---

## 15. Rules for AI agents

1. `MUST` distinguish implementation from live provider state.
2. `MUST NOT` assume MinIO/R2/AWS S3 without evidence.
3. `MUST` treat `S3_FILE_ORIGIN` as optional.
4. `MUST` document current Web buffered/multipart selection.
5. `MUST NOT` claim scanner availability because integration code exists.
6. `MUST NOT` claim cleanup scheduled because scripts exist.
7. `MUST NOT` use `storage: disabled` as proof of upload production readiness.
8. Live CORS/provider/backfill/backup/smoke assertions require fresh evidence.

## Чтение объектов сервером (PR 372)

`UploadService.getObjectBytes(key, maxBytes)` читает объект в память через сервисный клиент хранилища; для PDF отчёта сессии это фото чек-листа. Метод возвращает `null`, если объект больше `maxBytes`, и не меняет модель загрузки, карантина или очистки. Лимиты и поведение PDF описаны в `docs/contracts/CHECKLIST_SESSION_WORKFLOW.md`.

## Связанные документы

- `docs/runbooks/RAILWAY_DEPLOY_GUIDE.md`
- `docs/runbooks/DEPLOY_FOUNDATION.md`
- `docs/runbooks/MIGRATION_BACKUP_POLICY.md`
- `docs/quality/READINESS_AND_SECURITY_GATES.md`
- `.env.production.example`

## Лонгриды: файлы с неизменяемыми ссылками (PR 386)

Изображения, обложки и вложения лонгрида используют существующие material upload, multipart и quarantine/scanner
operations. `course_materials.longread_document_id` отделяет такие файлы от обычных материалов: общие material
routes не выдают, не заменяют и не удаляют их. Загрузка в один file ID допускается один раз; замена создаёт новый ID.
Форматы: JPEG/PNG/GIF/WebP и PDF/DOC/DOCX/PPT/PPTX/XLS/XLSX, совпадение расширения и MIME, прежние 50 MiB на файл,
не более 20 новых файлов в одном запросе (без общего лимита числа файлов документа). Общий registry дополнен
legacy Office и PPTX. Для longread file чистый scanner verdict дополнительно проверяется по magic bytes и структуре
Office-контейнера до promotion; `getObjectRange` ограничивает каждый запрос чтения 1 MiB и проверяет длину ответа,
поэтому multipart inspection не буферизует весь файл в API.

Скачивание проверяет текущий доступ к курсу и принадлежность файла доступной части закреплённой версии; обложки
закрытых/скрытых глав не дают доступа. Авторский preview не создаёт учебных записей. Изображения получают inline
URL, вложения — attachment; TTL использует существующую настройку и не превышает 300 секунд. Signed URL не входит
в сохранённый JSON или публикацию. Браузер обновляет URL картинки и повторно запрашивает ссылку при скачивании.

Свои блоки лонгридов хранят копии файлов под префиксом `saved-blocks/organizations/<организация>/<блок>/`; при вставке файл копируется в материалы целевого лонгрида как уже проверенный. Очистка `storage:cleanup` удаляет только объекты материалов (`organizations/<организация>/materials/` и их карантин): обложки, фото, логотипы и работы учеников она не трогает.

Перед существующей очисткой объектов `storage:cleanup` освобождает старые metadata rows только после проверки
черновика и **всех** immutable revisions под блокировкой документа. Ссылки публикаций/начатых прохождений удерживают
файлы после удаления из черновика. Сохранение черновика обновляет retention timestamp его файлов; pending multipart
uploads исключены, включая истёкшие сессии до отмены их storage parts существующей multipart cleanup. Dry-run остаётся режимом по умолчанию. Откат через выключение `longreadEnabled` сохраняет данные
и ownership guard; guard/list exclusion должны оставаться и при откате приложения, пока есть version-owned файлы.

Локальные PostgreSQL и browser проверки используют синтетическое хранилище/вердикты для воспроизводимых сценариев;
они не являются evidence production scanner/provider/CORS. Live rollout остаётся предметом существующего runbook.
Контракты API и миграции: [`API_CONTRACTS.md`](./API_CONTRACTS.md),
[`MIGRATION_BACKUP_POLICY.md`](../runbooks/MIGRATION_BACKUP_POLICY.md).

### Аудио и видео лонгрида (PR 387)

Та же цепочка принимает MP3/WAV и MP4/WebM с прежним лимитом 50 MiB; MIME WAV добавлен и в общий upload registry.
После clean verdict, до promotion, лонгрид проверяет MPEG Layer III frames/ID3, WAV format/data chunks,
MP4 box/track bounds и WebM doctype ограниченными range-запросами. Большой multipart-объект не буферизуется целиком;
MP4 moov ограничен 1 MiB. Это проверка контейнера, а не декодирование/транскодирование или гарантия кодека браузера.
Для WAV поддержаны PCM/IEEE float. Неподходящий контейнер и заражённый файл не получают доступного URL.

Медиа выдаётся inline с MIME и коротким presigned GET; S3 должен поддерживать Range/206 для перемотки. Плеер
обновляет истёкший URL при запуске/ошибке и восстанавливает позицию; источник не заменяется таймером во время
воспроизведения. Постер — ссылка на image того же документа. Разделение прав, pinning и удержание файлов всеми
версиями сохраняются. Прямой внешний HTTPS MP4/WebM URL и одобренный YouTube/Vimeo/RuTube embed не загружаются в S3
и не проходят scanner: сервер нормализует их данные, не делает удалённых fetch; доступность проверяет браузер.

Production web CSP разрешает HTTPS images/media и HTTPS storage connect (в т.ч. presigned multipart PUT),
iframe — только youtube-nocookie.com/player.vimeo.com/rutube.ru в их точных канонических origin. Script/object/frame-ancestor
ограничения сохранены. Provider CORS должен по-прежнему разрешать origin web, PUT и чтение ETag для multipart;
сами application headers не настраивают provider. Live scanner/CORS/провайдеры требуют отдельной проверки.

### Обмен лонгридами (PR 559)

Владелец скачивает сохранённый черновик как `.longread` или создаёт одноразовый код на 24 часа. Автор с правом создания лонгридов импортирует материал в свою организацию. Код погашается в транзакции создания копии. Новый код заменяет текущий.

Контейнер версии 1 хранит JSON-манифест (до 8 МиБ), вложения в порядке манифеста и подпись HMAC-SHA256. Лимит контейнера составляет 256 МиБ, лимит одного файла — 50 МиБ с отдельными пределами для шрифтов (2 МиБ), изображений вопросов (8 МиБ) и Lottie JSON (1 МиБ). Подпись проверяется ключом текущей установки, производным от `JWT_SECRET`. После смены этого секрета нужно заново скачать файл. Импорт проверяет фактический размер и содержимое каждого вложения. Манифест содержит главы, настройки, оформление и языковые версии черновика. Данные о публикациях, назначениях и чтении в контейнер не входят.

`getObjectSize` читает размер изображения вопроса через S3 HEAD, а `putVerifiedExchangeObject` записывает проверенные байты по новым ключам организации-получателя. В экспорт попадают доступные сканированные вложения лонгрида и проверенные изображения вопросов. При импорте эти байты повторно проходят проверку формата. Копия хранит собственные ключи вложений, изображений вопросов и анимаций. Lottie JSON проходит проверку структуры и отдаётся как скачиваемое вложение.

## Изображения тестов (PR 537)

`uploadAssessmentImage` сохраняет файл под ключом `organizations/<organizationId>/assessment-images/<id>.<ext>`. API проверяет тип и сигнатуру JPEG, PNG, GIF или WebP и применяет буферный лимит 8 МиБ. Библиотека автора выдаёт страницы идентификаторов только из префикса его организации. Для показа материала API выдаёт аутентифицированному пользователю краткосрочную ссылку чтения из того же организационного префикса. Идентификаторы файлов сохраняются в вопросах, вариантах, описаниях и снимках ответов. При резервном копировании и восстановлении сохранять объекты вместе с соответствующей базой. Аудио и видео в эту библиотеку не загружаются.
