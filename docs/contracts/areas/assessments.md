# Контракт области: тесты, вопросы, попытки

> **Статус:** `CURRENT`. Короткий контракт: состояния, правила, ошибки, права. Подробности (форматы вопросов, оценивание, аналитика, выгрузки, размещения, назначения) уже описаны в [`api/assessments.md`](../api/assessments.md) и сюда не копируются; подготовка к выгрузке во внешние форматы: [`ASSESSMENT_EXPORT_MAPPING.md`](../ASSESSMENT_EXPORT_MAPPING.md). Маршруты и схемы: рантайм OpenAPI и контроллеры. Карта моделей: [`DOMAIN_MODEL_MAP.md`](../DOMAIN_MODEL_MAP.md), раздел 8.

**Модули:** `assessments`, `assessment-questions`, `assessment-attempts`.
**Контроллеры:** `assessments/assessments.controller.ts`, `assessments/standalone-assessments.controller.ts`, `assessments/assessment-folders.controller.ts`, `assessments/assessment-images.controller.ts`, `assessments/assessment-feedback-templates.controller.ts`, `assessment-questions/assessment-questions.controller.ts`, `assessment-attempts/assessment-attempts.controller.ts`, `assessment-attempts/assessment-attempt-watch.controller.ts`.

## Состояния

| Сущность | Состояния | Как меняются |
| --- | --- | --- |
| Тест (`AssessmentStatus`) | `draft`, `published`, `archived` | `PATCH /assessments/:id/status` |
| Режим теста (`AssessmentMode`) | `graded` (оценивается), `survey` (опрос) | задаётся при создании; при наличии попыток менять нельзя |
| Попытка (`AssessmentAttemptStatus`) | `in_progress`, `completed`, `pending_review` | `…/attempts/start`, ответы, `…/attempts` (завершение); `pending_review` ждёт ручной проверки ответа, её выполняет `POST /assessment-reviews/:id` |
| Тип вопроса (`AssessmentQuestionType`) | `single_choice`, `multiple_choice`, `true_false`, `matching`, `ordering`, `fill_blank`, `short_answer`, `image_drop`, `card_sort`, `hotspot`, `numeric` | при создании вопроса |
| Способ оценки вопроса | `all_or_nothing`, `proportional`, `proportional_with_penalty`, `per_option` | при создании и правке |

## Правила

- Тест можно опубликовать, только если в нём есть вопросы и нет попытки в процессе; в тесте с оценкой у вопросов должны быть правильные ответы (опрос публикуется без них). Правка опубликованного теста требует подтверждения; одновременная правка двумя авторами даёт конфликт.
- Попытка начинается явным `start`; ответы пишутся по одному, закрытые ответы нельзя очистить; для теста с лимитом времени ответы отправляются только в рамках попытки; лимит попыток 1–10, лимит времени 1–600 минут, действует пауза до повтора.
- Курс может требовать завершения до попытки. Проверку ответов делает сервер; правильные ответы слушателю не отдаются. Результаты, отчёты и сертификат: [`learning-progress.md`](./learning-progress.md).
- Опрос (`survey`) отдельное назначение: в курс не ставится, содержит только вопросы с выбором и текстом и имеет форму обратной связи.
- Банк вопросов, выборка вопросов из папки банка, привязка вопроса к банку и отвязка: правки банка требуют просмотра применений.
- Авторов у теста несколько: создатель, соавторы и те, кто назначает; менять создателя может только администратор, менять соавторов и назначающих только автор.
- Назначение теста вне курса идёт через «самостоятельные назначения» (по человеку, по ссылке); размещения теста в курсе и в лонгриде: [`api/assessments.md`](../api/assessments.md).
- Этап 28.11: вопросы «место на картинке» (`hotspot`) и «число» (`numeric`), тема у вопроса, время на вопрос, пересдача только ошибок, учёт ухода со страницы: [`api/assessments.md`](../api/assessments.md#test-limits-topics-and-new-question-types-stage-2811).
- Метрики попыток: `lms_assessment_attempts_total` (начато, завершено); завершение с исходом `error` значит, что ответы не удалось проверить или записать, и это сигнал [`LmsAssessmentCompletionErrors`](../../runbooks/SLO_ALERTS.md).

## Ошибки

| Код | Когда |
| --- | --- |
| 400 | нет вопросов или опубликовать нельзя; попытка не начата, нет активной попытки, лимит попыток, пауза до повтора, курс не завершён, тест не опубликован; ответ не из этого теста, ответы не подходят форме, неверный черновик сопоставления, порядка, сортировки или картинки; у теста нет лимита времени, а отправка идёт по попытке; опрос поставлен в курс или в урок; неверные пределы времени и попыток |
| 403 | нет права на тест; чужой результат; менять создателя не администратор; менять соавторов или назначающих не автор; папка с тестами вне назначенных инструктору курсов или с закрытыми папками |
| 404 | тест, вопрос, вариант ответа, попытка, размещение, папка, шаблон, картинка, цель назначения не найдены или чужие |
| 409 | тест изменён другим автором; публикация при попытке в процессе; смена режима при наличии попыток; нужно подтвердить правку опубликованного теста; нужно просмотреть применения вопроса; форма обратной связи уже отправлена |

## Права

| Политика | Роли |
| --- | --- |
| `assessmentsRead` (список, открыть тест, просмотр) | admin, manager, instructor, mentor, learner |
| `assessmentsCreate` (создание, правка, папки, размещения) | admin, instructor |
| `assessmentQuestionsRead`, `assessmentAnswerOptionsRead` | admin, manager, instructor |
| `assessmentQuestionsCreate`, `assessmentAnswerOptionsCreate` | admin, instructor |
| `assessmentAttemptsCreate` (попытка) | admin, manager, instructor, learner |
| `assessmentAttemptResultsRead` | admin, manager, instructor, learner |
| `assessmentAttemptsRead` (результаты и аналитика; наставник только читает) | admin, manager, instructor, mentor |
| `assessmentAnswerReview` | admin, instructor, manager, mentor, learner |

Инструктор дополнительно ограничен своими курсами; слушатель видит только свои результаты. Размещения и назначения вне курса проверяют право на тест внутри сервиса. Полная таблица: [`API_RBAC_MATRIX.md`](../API_RBAC_MATRIX.md).

## Проверка работ (этап 27.11)

- `GET /assessment-reviews` по умолчанию отдаёт ответы, которые ждут проверки (`status=pending`). С `status=reviewed` отдаёт уже проверенные: к каждому ответу добавлены `state`, `score`, `comment` и `reviewedAt`, `canReview` равно `false`. Права и область видимости те же, что у очереди (`assessmentAnswerReview`; руководитель видит свою команду, остальные только свои тесты).
- Экран «Проверка работ» (`/admin/reviews` для администратора, `/instructor/reviews` для инструктора) собирает в один список два источника: ответы на вопросы теста с ручной проверкой (`assessment-reviews`) и сданные чек-листы (`checklist-instances/review-queue`). Если роли недоступен один из источников, экран показывает второй и пишет об этом. Оценка ответа теста ставится в окне экрана тем же `POST /assessment-reviews/{id}`; чек-лист по кнопке «Проверить» открывается на странице проверки чек-листов.
- `POST /assessment-reviews/{id}/return` (тело `{ comment }`, комментарий обязателен) возвращает ответ на доработку: попытка снова становится `in_progress`, ответы ученика переносятся в черновик (`lockedAnswers`), прежние строки ответов помечаются удалёнными (комментарий проверяющего остаётся на возвращённой строке), ученику уходит уведомление `assessment_returned`. Ученик продолжает на странице прохождения: `POST …/attempts` с черновиком отдаёт `returned` с комментариями, баннер показывает их. После повторной отправки все ответы со свободным текстом снова ждут проверки. Тест внутри лонгрида вернуть нельзя (400); `canReturn` в очереди показывает, доступна ли кнопка (автор теста или роль с правом записи).

## Связанное

- Курсы и уроки: [`courses-lessons.md`](./courses-lessons.md). Отчёты: [`reports-analytics.md`](./reports-analytics.md). Папки тестов: [`api/assessments.md`](../api/assessments.md).
