# Контракт области: уведомления, outbox, фоновые задачи

> **Статус:** `CURRENT`. Короткий контракт: состояния, правила, ошибки, права. Маршруты и схемы: рантайм OpenAPI и контроллеры; поля: `apps/api/prisma/schema.prisma`. Карта моделей: [`DOMAIN_MODEL_MAP.md`](../DOMAIN_MODEL_MAP.md), раздел 11. Метрики и оповещения: [`OBSERVABILITY.md`](../../runbooks/OBSERVABILITY.md), сценарии сбоев: [`INCIDENT_RESPONSE.md`](../../runbooks/INCIDENT_RESPONSE.md).

**Модули:** `notifications`, `outbox`, `background-jobs`.
**Код:** `notifications/notifications.controller.ts` (единственные маршруты области), `outbox/outbox.service.ts`, `background-jobs/background-jobs.service.ts`.

## Состояния

| Сущность | Состояния | Как меняются |
| --- | --- | --- |
| Уведомление в приложении (`Notification`) | не прочитано (`readAt` пусто), прочитано | `PATCH /notifications/:id/read`, `PATCH /notifications/read-all` |
| Событие outbox (`OutboxEvent`) | ожидает (`publishedAt` пусто), передано в очередь | рабочий процесс передаёт события по одному в порядке создания; переданные хранятся 7 суток и затем удаляются |
| Фоновая задача | ожидает (`waiting`), выполняется (`active`), отложена (`delayed`), не удалась (`failed`), в очереди недоставленных (`deadLetter`), завершена | очередь на Redis (BullMQ); без `REDIS_URL` она выключена, состояние очереди `disabled` |

## Правила

- Уведомление в приложении только хранится в таблице: человек читает свои уведомления (список с постраничным курсором, число непрочитанных). Письма и сообщения в Telegram уходят не отсюда, а напрямую через почтовый и Telegram-шлюзы; их результат считает метрика `lms_notification_deliveries_total`.
- Outbox: событие пишется в той же транзакции базы, что и изменение, поэтому «изменение есть, события нет» не бывает. Рабочий процесс (`BACKGROUND_JOBS_RUN_WORKER=true`) каждую секунду берёт события без блокировок (`FOR UPDATE SKIP LOCKED`), ставит задачу в очередь с ключом `outbox:<id>` и отмечает событие переданным. Если очередь недоступна, событие остаётся ожидающим и передаётся при следующем проходе; доставка «хотя бы один раз», а повтор отсекает ключ идемпотентности.
- Без `REDIS_URL` задача не ставится: постановка отвечает 503, а outbox оставляет событие ожидающим. Задача по умолчанию делает до 5 попыток с паузой 1 секунда (параметры задаются при постановке); обработчик имени регистрируется один раз, повторная регистрация отвергается. Исчерпанные попытки считает метрика `lms_background_job_retry_exhausted_total`.
- В метках метрик и в журналах нет идентификаторов людей, адресов и текстов.

## Типы уведомлений

Реестр типов — набор ключей `notifications.types` в переводах веб-приложения (в коде типа-перечисления нет: тип это строка в `Notification.type`). Тест `apps/api/src/common/type-registries.docs.spec.ts` требует, чтобы каждый тип, который создаёт код API, был в переводах и в этой таблице, а каждая строка таблицы была в переводах.

| Тип | Заголовок в интерфейсе |
| --- | --- |
| `assessment_assigned` | Назначен тест |
| `assessment_due_soon` | Приближается срок теста |
| `assessment_failed` | Тест не сдан |
| `assessment_passed` | Тест сдан |
| `assessment_returned` | Тест возвращён на доработку |
| `assessment_review_due` | Срок проверки истёк |
| `assignment_due_changed` | Срок назначенного курса перенесён (получает ученик или каждый член группы; приходит, только если дата изменилась) |
| `assignment_reminder` | Напоминание о назначенном курсе от администратора или руководителя (кнопка «Напомнить» в «Назначениях») |
| `badge_lost` | Бейдж потерян |
| `badge_scan_series` | Серия сканирований бейджа |
| `certificate_expiring` | Срок сертификата заканчивается через 30 дней или меньше (один раз на сертификат; письмо уходит, если почта настроена) |
| `checklist_instance_transferred` | Вам передана проверка |
| `checklist_session_completed` | Сессия наблюдения завершена |
| `checklist_session_deleted` | Сессия наблюдения удалена |
| `checklist_session_incomplete_after_start_reminder` | Сессия ещё не завершена |
| `checklist_session_message` | Сообщение по сессии |
| `checklist_session_observer_deactivated` | Наблюдатель заблокирован |
| `checklist_session_observer_unavailable` | Наблюдатель недоступен |
| `checklist_session_pre_start_reminder` | Сессия скоро начнётся |
| `checklist_session_rescheduled` | Сессия наблюдения изменена |
| `checklist_session_scheduled` | Назначена сессия наблюдения |
| `longread_assigned` | Назначен лонгрид |
| `longread_due_soon` | Приближается срок лонгрида |
| `longread_feedback_question` | Вопрос о лонгриде |
| `longread_feedback_reply` | Ответ автора лонгрида |
| `longread_reset` | Прочитайте лонгрид заново |
| `manager_overdue_reminder` | Напоминание о просроченном обучении |

## Ошибки

| Код | Когда |
| --- | --- |
| 404 | уведомление не найдено или принадлежит другому человеку или организации |
| 503 | постановка фоновой задачи при выключенной очереди (нет `REDIS_URL`): «Background jobs are not configured» |
| 409 | при запуске: обработчик или расписание фоновой задачи с таким именем уже зарегистрированы (ошибка программиста, не ответ API) |

Ошибка передачи события не доходит до клиента: она пишется в журнал и в `lms_outbox_publish_errors_total`, событие остаётся ожидающим.

## Права

| Политика | Роли |
| --- | --- |
| `notificationsRead` | admin, manager, instructor, learner |
| `notificationsWrite` (отметить прочитанным) | admin, manager, instructor, learner |

Каждый видит и меняет только свои уведомления. У outbox и фоновых задач маршрутов нет.

## Связанное

- Отправка писем и Telegram: `common/mail/mailer.ts`, `common/telegram/telegram.ts`. Состояние очереди и пороги оповещений: [`SLO_ALERTS.md`](../../runbooks/SLO_ALERTS.md).
