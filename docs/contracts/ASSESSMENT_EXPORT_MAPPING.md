# Подготовка к экспорту теста в SCORM и xAPI

Статус: подготовка (PR 543). Сам экспорт **не сделан**: в коде нет упаковщика, нет публичных ручек экспорта и нет внешних вызовов (сервера записей LRS нет). По границам MVP (`docs/product/MVP_SCOPE_LOCK.md`) поддержка SCORM, xAPI и LTI вне объёма, поэтому при включении экспорта этот документ границ нужно обновить.

Цель: тест описан независимо от экранов, а результат попытки независимо от стандарта, чтобы экспорт потом стал упаковкой, а не переписыванием.

## 1. Описание теста

Код: `apps/api/src/modules/assessments/assessment-description.ts`. Формат версионирован, схема строгая.

| Поле | Значение |
| --- | --- |
| `format` | всегда `lms.assessment` |
| `version` | `1`; другую версию схема отвергает |
| `settings` | режим (`graded` или `survey`), название, описание, материал, экраны (`presentation`), проходной балл, число попыток, лимит времени, сообщения, показ ответов, перемешивание, правила подсчёта (`policy`) |
| `questions` | вопросы в порядке показа: тип, название, текст, картинка и материал, баллы, способ начисления, определение (правильные ответы), пояснения, варианты ответа |
| `export` | отключённая заготовка: `enabled` может быть только `false`, список `profiles` пуст (в будущем `scorm12`, `scorm2004`, `xapi`) |

Идентификаторы вопросов и вариантов стабильны и неповторимы внутри теста. Функция `describeAssessment` превращает тест (черновик автора, а при его отсутствии сохранённые строки) в описание, `assessmentFromDescription` проверяет описание по схеме и возвращает содержимое теста. Цепочка «тест → описание → тест» даёт то же содержимое для всех девяти типов вопросов (проверяет `assessment-description.spec.ts`). Служебный метод `AssessmentsService.getDescription` читает описание сохранённого теста; ни одна ручка его не отдаёт.

## 2. Событийная модель результата

Код: `apps/api/src/common/assessment-result-events.ts`. Из строк попытки и ответов функция `attemptToEvents` строит нейтральную последовательность:

| Событие | Поля |
| --- | --- |
| `attempt_started` | попытка, тест, сотрудник, время начала |
| `question_answered` | вопрос, `correct` (`null`, пока ответ ждёт проверки человеком), баллы, `reviewPending`, время |
| `attempt_completed` | баллы, максимум, процент, статус `passed`, `failed`, `completed` (опрос без вердикта) или `pending_review`, время окончания |

У попытки, которая ещё идёт, события завершения нет. Сейчас эта модель нигде не подключена к журналу и аналитике: она готова и проверена тестами, а подключение входит в работу по включению экспорта.

## 3. Соответствие полей

### SCORM 1.2

| Поле теста или события | Поле SCORM 1.2 |
| --- | --- |
| `attempt_started` | `cmi.core.lesson_status` = `incomplete` |
| `attempt_completed.status` `passed` / `failed` | `cmi.core.lesson_status` = `passed` / `failed` |
| `attempt_completed.status` `completed` (опрос) | `cmi.core.lesson_status` = `completed` |
| `attempt_completed.score` | `cmi.core.score.raw` |
| ноль и максимум теста | `cmi.core.score.min` = `0`, `cmi.core.score.max` = `maxScore` |
| проходной балл | `cmi.student_data.mastery_score` |
| лимит времени | `cmi.student_data.max_time_allowed` |
| время попытки | `cmi.core.session_time` |
| `question_answered` | `cmi.interactions.n.id`, `.type`, `.student_response`, `.result` (`correct` / `wrong`), `.weight` |

### SCORM 2004

| Поле теста или события | Поле SCORM 2004 |
| --- | --- |
| попытка идёт / окончена | `cmi.completion_status` = `incomplete` / `completed` |
| `passed` / `failed` | `cmi.success_status` = `passed` / `failed` (у опроса `unknown`) |
| `score` | `cmi.score.raw`, `cmi.score.min`, `cmi.score.max`, `cmi.score.scaled` (процент от 0 до 1) |
| проходной балл | `cmi.scaled_passing_score` |
| лимит времени | `cmi.max_time_allowed`, `cmi.time_limit_action` |
| время попытки | `cmi.session_time` |
| `question_answered` | `cmi.interactions.n.id`, `.type`, `.learner_response`, `.result`, `.weight`, `.timestamp` |

### xAPI

| Событие | Запись xAPI |
| --- | --- |
| `attempt_started` | глагол `attempted` |
| `question_answered` | глагол `answered`; `object.definition.interactionType`, `result.response`, `result.success`, `result.score` |
| `attempt_completed` | глаголы `completed`, затем `passed` или `failed` (у опроса только `completed`) |
| баллы | `result.score.raw`, `result.score.min`, `result.score.max`, `result.score.scaled` |
| тест | `object` типа активность с идентификатором теста и названием |

## 4. Какие типы вопросов экспортируются

| Тип вопроса | Тип взаимодействия | Экспорт |
| --- | --- | --- |
| один ответ (`single_choice`) | `choice` | да |
| несколько ответов (`multiple_choice`) | `choice` с несколькими ответами | да |
| верно / неверно (`true_false`) | `true-false` | да |
| соответствие (`matching`) | `matching` | да; лишние ответы-отвлекающие описываются как правые элементы без пары |
| порядок (`ordering`) | `sequencing` | да |
| заполнение пропусков (`fill_blank`) | `fill-in` | да |
| короткий ответ (`short_answer`) | `fill-in`; при ручной проверке в SCORM 2004 `long-fill-in`, в SCORM 1.2 `performance` | да, без автоматической оценки при ручной проверке |
| перетаскивание на изображение (`image_drop`) | нет подходящего типа (`other` в SCORM 2004 и xAPI) | **нет**: зоны и картинка не передаются; вопрос уходит как пропущенный с пометкой в отчёте экспорта |
| сортировка карточек (`card_sort`) | ближайший `matching` | **нет** в первой версии: карточки и категории с картинками не передаются |
| место на картинке (`hotspot`) | нет подходящего типа (`other`) | **нет**: картинка и зоны не передаются |
| число (`numeric`) | `numeric` | да; допуск передаётся как границы «от» и «до» |

Опрос (`mode` = `survey`): вопросы с выбором идут как `choice` (в SCORM 1.2 допустим `likert`), баллов и вердикта нет.

## 5. Что потребуется для включения

1. Упаковщик: сборка пакета (`imsmanifest.xml`, страницы теста, скрипты) для SCORM 1.2 и 2004 из описания теста.
2. Профили и настройки: выбор профиля (`scorm12`, `scorm2004`, `xapi`), соответствие по таблицам выше, отчёт о том, какие вопросы не вошли.
3. Для xAPI: адрес LRS, учётные данные (хранить как секреты окружения, не в данных теста), повторная отправка при сбое, учёт доступа.
4. Ручки и права: скачивание пакета только авторам; запись в `docs/contracts/api/assessments.md` и в карту прав.
5. Подключение событийной модели к журналу попыток и аналитике.
6. Обновить `docs/product/MVP_SCOPE_LOCK.md` (SCORM и xAPI перестают быть вне объёма) и проверить права на использование стандартов.

## 6. Что проверяют тесты

- `assessment-description.spec.ts` и `assessment-description.database.spec.ts`: цепочка «тест → описание → тест», версия, стабильные идентификаторы, отказ при включённом экспорте.
- `assessment-result-events.spec.ts`: порядок событий, статусы, опрос без вердикта, ответ на ручной проверке.
- `assessment-export-boundary.spec.ts`: нет ручки со словами SCORM, xAPI, LRS, LTI или пакета; в описании и событиях нет внешних вызовов; ни один контроллер не отдаёт описание.
