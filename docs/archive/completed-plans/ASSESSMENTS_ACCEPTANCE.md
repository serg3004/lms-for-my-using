# Матрица приёмки модуля «Тесты» (PR 536)

Требования описаны в [плане модуля «Тесты»](ASSESSMENTS_MODULE_PLAN.md). Приёмка выполнена 2026-11-29: у каждого разрыва 99–121 и 145 есть автоматическая проверка в CI (таблица ниже), а сквозной сценарий и права проходят в [одном тесте на настоящей базе PostgreSQL][acceptance]. Ручные проверки на устройствах владельца остаются в [OWNER_CHECKS.md](../../product/future/OWNER_CHECKS.md).

Как читать колонки: «Проверки» — файлы, которые падают при поломке разрыва; «Что смотреть при ручной проверке» — то, что автотест не видит (внешний вид, телефон, живые данные).

| Разрыв | Проверки | Что смотреть при ручной проверке |
|---|---|---|
| 99 | [Папки в браузере][folders], [операции с папками в PostgreSQL][folders-db], [сквозной тест][acceptance] (перенос теста в папку) | Перенос теста в папку и появление в библиотеке со счётчиком. |
| 100 | [Фильтры, сортировка и страницы в браузере][library] | Сохранение выбранного фильтра при работе с тестом и возврате в библиотеку. |
| 101 | [Создание, порядок, предпросмотр и публикация][editor], [копирование как черновик и «Где используется»][folders-db], [меню библиотеки][context-menu] | Несохранённые правки при уходе со страницы. |
| 102 | [Завершение по таймеру][types], [две параллельные попытки не обходят лимит][types-db] | Задать лимит в редакторе и проверить сообщение сотруднику. |
| 103 | [Прохождение семи типов][types], [правка типизированного вопроса автором][typed-compat], [все типы на базе][types-db] | Создать и отредактировать вопросы через интерфейс автора. |
| 104 | [Окно доступности, пауза между попытками, фиксация ответов и показ по одному вопросу на базе][types-db], [модель показа вопросов][taking-model] | Границы окна в часовом поясе организации и режимы разбора глазами сотрудника. |
| 105 | [Предупреждение о правке вопроса по ссылке][bank], [правка общего вопроса и выборка N вопросов на базе][types-db] | Подключить вопрос из папки банка и импортировать. |
| 106 | [Возобновление с сохранёнными ответами][types] | Навигация, отметка «вернуться» и разбор на телефоне. |
| 107 | [Расчёт аналитики с разбивкой по месту][results], [аналитика в сквозном тесте][acceptance] | Сверить распределение, сложность, подразделения и динамику на живых данных. |
| 108 | [Очередь выгрузки и права на файл][exports], [формирование PDF][pdf], [настоящие XLSX и PDF в сквозном тесте][acceptance] | Открыть файлы в Excel и PDF-просмотре, сверить фильтры. |
| 109 | [Повторное открытие вопроса и ключа][results], [правка общего вопроса не меняет старую попытку][types-db], [отчёт показывает вопросы по снимку][report-db] | Изменить опубликованный тест и сверить старую попытку и журнал. |
| 110 | [Один тест в курсе, лонгриде и самостоятельно на базе][longread-db], [самостоятельная и курсовая попытка в сквозном тесте][acceptance] | Опубликовать самостоятельный тест и проверить тот же тест в курсе и лонгриде глазами сотрудника. |
| 111 | [Назначение и прохождение по ссылке в браузере][standalone], [назначение сотруднику, группе, подразделению, срок и «Мои тесты» на базе][types-db] | Результат без курса у сотрудника. |
| 112 | [Очередь проверки, права, напоминание и итог на базе][types-db], [проверка вручную в сквозном тесте][acceptance] | Комментарий проверяющего и уведомление сотруднику на живых данных. |
| 113 | [Разбор адресов материалов у каждого поставщика][materials], [описание теста с материалом][description], [заголовки безопасности][security] | Материалы у вопроса, варианта и описания на телефоне, в предпросмотре и в разборе. |
| 114 | [Схема оформления: титульный и финальный экран][presentation], [запись без финального экрана на базе][types-db], [доступность][a11y-presentation] | Три варианта завершения глазами сотрудника. |
| 115 | [Схема оформления: акцент и шрифт][presentation], [тема организации на базе][types-db], [доступность][a11y-presentation] | Тема организации и переопределение акцента и шрифта тестом. |
| 116 | [Два новых типа и сопоставление с дистракторами в браузере][new-types], [хранение, скрытие ключа и разбор на базе][types-db], [разбор ответов][grading] | Смена режима выбора и ввод с клавиатуры. |
| 117 | [Опрос в браузере: прохождение, сборка и отчёт][survey-e2e], [опрос на базе][survey-db] | Опрос со шкалой Ликерта и отчёт по ответам на живых данных. |
| 118 | [Редактор изображений в браузере][image-e2e], [модель редактора][image-model] | Рисование на телефоне и восстановление исходной картинки. |
| 119 | [Предупреждение о втором авторе, защита от перезаписи и соавтор в браузере][coedit-e2e], [права соавтора на базе][coedit-db] | Два автора в разных окнах. |
| 120 | [Описание теста и события результата][description], [граница выгрузки][boundary], [описание на базе][description-db] | Сверка полей с форматами SCORM и xAPI при подключении выгрузки. |
| 121 | [Анкета в браузере: шаблон, прохождение, отчёт][feedback-e2e], [анкета на базе][feedback-db], [сводка анкет][feedback-report] | Анкета на телефоне и отчёт «Кто заполнил». |
| 145 | [Отчёт по попытке в браузере][report-e2e], [доступ администратора, создателя и преподавателей курса на базе][report-db], [PDF на четырёх языках][report-unit], [частичный балл][grading], [сквозной тест][acceptance] | Открыть PDF на 65 вопросов и сверить числа со списком попыток. |

Сквозной сценарий [одним тестом на базе][acceptance] связывает папку, тест со всеми видами вопросов (выбор, несколько ответов с частичным баллом, верно/неверно, соответствие, порядок, пропуски, ответ с проверкой вручную), самостоятельное назначение и размещение в курсе, прохождение, ручную проверку, результаты, аналитику (в том числе «руководитель видит только свою команду»), выгрузку в XLSX и PDF, отчёт по попытке и анкету; числа попытки в результате, аналитике и отчёте одни и те же. Тот же тест проверяет доступ: руководитель, чужой преподаватель, сам сотрудник и пользователь другой организации не открывают отчёт, а администратор другой организации получает «не найдено» на результаты, аналитику, отчёт, анкету, выгрузку и прохождение. Размещение в лонгриде проверяет [отдельный тест лонгрида][longread-db], потому что его попытки идут через упражнения лонгрида. Контракты API описаны в [API_CONTRACTS.md](../../contracts/API_CONTRACTS.md).

[acceptance]: ../../../apps/api/src/integration/assessment-acceptance.database.spec.ts
[folders]: ../../../apps/e2e/tests/assessment-folders.spec.ts
[folders-db]: ../../../apps/api/src/integration/assessment-folders.database.spec.ts
[library]: ../../../apps/e2e/tests/assessment-library.spec.ts
[context-menu]: ../../../apps/web/src/app/assessment-builder/AssessmentLibrary.contextMenu.spec.tsx
[editor]: ../../../apps/e2e/tests/assessment-editor.spec.ts
[types]: ../../../apps/e2e/tests/assessment-question-types.spec.ts
[types-db]: ../../../apps/api/src/integration/assessment-question-types.database.spec.ts
[typed-compat]: ../../../apps/e2e/tests/assessment-typed-compat.spec.ts
[taking-model]: ../../../apps/web/src/app/assessment-taking/model.spec.ts
[bank]: ../../../apps/e2e/tests/assessment-question-bank.spec.ts
[results]: ../../../apps/api/src/modules/assessment-attempts/assessment-results.service.spec.ts
[exports]: ../../../apps/api/src/modules/assessment-attempts/assessment-exports.service.spec.ts
[pdf]: ../../../apps/api/src/modules/assessment-attempts/assessment-export-file.spec.ts
[standalone]: ../../../apps/e2e/tests/assessment-standalone.spec.ts
[longread-db]: ../../../apps/api/src/integration/longread-exercises.database.spec.ts
[materials]: ../../../packages/shared/src/assessment-materials.spec.ts
[description]: ../../../apps/api/src/modules/assessments/assessment-description.spec.ts
[description-db]: ../../../apps/api/src/integration/assessment-description.database.spec.ts
[security]: ../../../apps/api/src/integration/security.audit.spec.ts
[presentation]: ../../../packages/shared/src/assessment-presentation.spec.ts
[a11y-presentation]: ../../../apps/e2e/accessibility-tests/assessment-presentation.spec.ts
[new-types]: ../../../apps/e2e/tests/assessment-new-question-types.spec.ts
[grading]: ../../../apps/api/src/common/assessment-grading.spec.ts
[survey-e2e]: ../../../apps/e2e/tests/assessment-survey-mode.spec.ts
[survey-db]: ../../../apps/api/src/integration/assessment-survey-mode.database.spec.ts
[image-e2e]: ../../../apps/e2e/tests/assessment-image-editor.spec.ts
[image-model]: ../../../apps/web/src/features/assessment-materials/image-editor-model.spec.ts
[coedit-e2e]: ../../../apps/e2e/tests/assessment-co-editing.spec.ts
[coedit-db]: ../../../apps/api/src/integration/assessment-co-editing.database.spec.ts
[boundary]: ../../../apps/api/src/modules/assessments/assessment-export-boundary.spec.ts
[feedback-e2e]: ../../../apps/e2e/tests/assessment-feedback-form.spec.ts
[feedback-db]: ../../../apps/api/src/integration/assessment-feedback.database.spec.ts
[feedback-report]: ../../../apps/api/src/modules/assessment-attempts/assessment-feedback-report.spec.ts
[report-e2e]: ../../../apps/e2e/tests/assessment-attempt-report.spec.ts
[report-db]: ../../../apps/api/src/integration/assessment-attempt-report.database.spec.ts
[report-unit]: ../../../apps/api/src/modules/assessment-attempts/assessment-attempt-report.spec.ts
