# Контракт области: прогресс, сертификаты, кабинет слушателя

> **Статус:** `CURRENT`. Короткий контракт: состояния, правила, ошибки, права. Маршруты и схемы: рантайм OpenAPI и контроллеры; поля: `apps/api/prisma/schema.prisma`. Карта моделей: [`DOMAIN_MODEL_MAP.md`](../DOMAIN_MODEL_MAP.md), раздел 6.

**Модули:** `progress`, `certificates`, `learner-dashboard`.
**Контроллеры:** `progress/progress.controller.ts`, `certificates/certificates.controller.ts`, `learner-dashboard/learner-dashboard.controller.ts`.

## Состояния

| Сущность | Состояния | Как меняются |
| --- | --- | --- |
| Прогресс (`ProgressStatus`) | `not_started`, `in_progress`, `completed` | `POST /progress`; повторный вызов для той же цели обновляет строку, а не создаёт новую |
| Сертификат (`CertificateStatus`) | `issued`, `expired`, `revoked` | выдаётся `POST /certificates`; `POST /certificates/:id/revoke` отзывает (запись остаётся в списке); `expired` ставит проверка сроков `POST /certificates/expiry-sweep` (администратор или менеджер запускает её через API; на экране «Сертификаты» состав списка считается по сроку и без неё) |

## Правила

- Прогресс бывает по уроку и по курсу целиком. Строка по уроку одна на (курс, урок, слушатель), строка по курсу одна на (организация, курс, слушатель); одновременные записи не создают дубль.
- Слушатель записывает прогресс только себе и только по курсу, который ему назначен или который разрешает самозапись (`selfEnrollmentEnabled`). Менеджер видит и пишет только по сотрудникам своей зоны.
- Прогресс по уроку-лонгриду так не пишется: его считает отдельное действие завершения главы ([`api/longreads.md`](../api/longreads.md)).
- Сертификат выдаётся, если курс завершён (все опубликованные уроки курса пройдены, и такой урок есть) или есть сданная попытка теста. Повторная выдача возвращает уже выданный сертификат.
- Список сертификатов (этап 28.3, экран «Сертификаты»): `GET /certificates?page&pageSize&standing=valid|soon|expired&q` отвечает `{ items, page, pageSize, total, counts: { all, valid, soon, expired } }`; у каждой записи есть `verificationCode` (номер на сертификате). «Действует» включает бессрочные, «Скоро истекает» - срок в ближайшие 30 дней, «Истёк» - `expired` или срок прошёл; отозванный не входит ни в одно из трёх, но входит в `all`. Поиск идёт по имени, почте и названию курса. Слушатель видит в списке только свои сертификаты, менеджер - сертификаты своей зоны.
- `POST /certificates/expiry-reminders` (admin, manager) пишет напоминание `certificate_expiring` каждому, чей сертификат кончается в ближайшие 30 дней или уже кончился (не чаще раза в сутки на человека и курс, бессрочные пропускаются) и отвечает `{ notified, candidates }`. `POST /certificates/:id/reassign` (admin, manager) открывает повторное прохождение курса (`Assignment.source = recert`, срок 14 дней; если курс уже назначен и не пройден, ничего не добавляется) и отвечает `{ created }`. `POST /certificates/:id/revoke` (admin, manager) отзывает сертификат (`{ revoked }`, повтор ничего не меняет, запись аудита `certificate.revoked`).
- Этап 28.5: `GET /certificates?view=staff` отдаёт инструктору сертификаты по его курсам, наставнику все сертификаты организации (экран «Результаты»). Прогресс по назначению можно записать вручную: `PATCH /assignments/{id}/progress` (см. [`assignments-targets.md`](./assignments-targets.md)).
- Сертификат видит сам владелец, менеджер по своей зоне и роли admin, manager, instructor организации. PDF сертификата строится по запросу (`GET /certificates/:id/pdf`).
- Кабинет слушателя (`GET /learner-dashboard`) показывает только данные самого вызывающего: счётчики курсов, назначений, тестов и сертификатов, до трёх курсов «продолжить», до пяти ближайших сроков и до пяти последних событий. Для расчёта просматривается не более 500 последних завершений.

## Ошибки

| Код | Когда |
| --- | --- |
| 400 | прогресс по уроку-лонгриду записан обычным маршрутом |
| 403 | слушатель пишет прогресс по курсу, который ему не назначен и без самозаписи; сертификат запрошен до завершения курса и без сданного теста; сертификат чужого человека вне зоны вызывающего |
| 404 | прогресс, курс, урок, пользователь или сертификат не найдены или чужие |

## Права

| Политика | Роли |
| --- | --- |
| `progressRead` | admin, manager, instructor, mentor, learner |
| `progressCreate` | admin, manager, instructor, learner |
| `certificatesRead` | admin, manager, instructor, mentor, learner |
| `certificatesCreate` | admin, manager, instructor |
| `learnerDashboardRead` | admin, manager, instructor, learner |

Инструктор дополнительно ограничен своими курсами. Полная таблица: [`API_RBAC_MATRIX.md`](../API_RBAC_MATRIX.md).

## Связанное

- Курсы и уроки: [`courses-lessons.md`](./courses-lessons.md). Назначения и цели: [`assignments-targets.md`](./assignments-targets.md). Тесты: [`api/assessments.md`](../api/assessments.md).
