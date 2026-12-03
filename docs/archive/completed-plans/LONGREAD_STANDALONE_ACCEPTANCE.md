# Матрица приёмки самостоятельного лонгрида (PR 554)

Требования описаны в [плане «Лонгрид как самостоятельный материал»](LONGREAD_STANDALONE_PLAN.md). Приёмка PR 546–553 выполнена 2026-11-29: у каждого разрыва 123–128 есть автоматическая проверка, которая падает при поломке.

Как читать колонки: «Проверки» — файлы, которые падают при поломке разрыва; «Что смотреть при ручной проверке» — то, что автотест не видит (вид, телефон, Excel). Пункты ручной проверки собраны в [`OWNER_CHECKS.md`](../../product/future/OWNER_CHECKS.md).

| Разрыв | Проверки | Что смотреть при ручной проверке |
|---|---|---|
| 123 лонгрид отдельная сущность, один в несколько курсов | [Перенос и старые адреса на базе][entity-db], [запросы: создать, подключить в два курса, отключить, права, чужая организация][api-db], [вход из курса и из списка][entrypoints], [сквозной тест][acceptance-db] | Миграция `20261129...` на копии боевой базы: число лонгридов равно числу уроков-лонгридов, старые адреса открываются. |
| 124 прогресс по месту | [Чтение в курсе и самостоятельно раздельно, перенос, «прочитать заново» в одном месте][progress-db], [прогресс и «Продолжить» в браузере][progress-e2e], [сквозной тест: результат курса не меняется от самостоятельного чтения и отключения][acceptance-db] | Сотрудник, который читал в курсе, открывает лонгрид по назначению и видит чтение с начала; курс остаётся пройденным. |
| 125 файлы и упражнения без курса | [Файлы и упражнения без курса на базе][files-db], [файлы лонгрида в браузере][files-e2e], [упражнения в браузере][exercises-e2e], [упражнения на базе][exercises-db] | Загрузить картинку и файл в лонгрид без курса, пройти упражнение, увидеть результат в аналитике. |
| 126 папки, список, создание вне курса | [Папки, список, фильтры и создание в папку на базе][folders-db], [папки и список в браузере][folders-e2e], [«Где используется» и отключение][editor-e2e] | Вид списка по макету «Лонгриды как материал», 360 px. |
| 127 назначение, «Мои материалы», ссылка и QR | [Назначение человеку, группе, подразделению, руководитель, ссылка, напоминание на базе][assign-db], [назначение, ссылка и QR, «Мои материалы», чтение в браузере][assign-e2e], [экран руководителя][manager-spec], [«Мои материалы»][materials-spec] | Уведомление и напоминание о сроке; QR с телефона. |
| 128 аналитика по месту | [Места раздельно, сумма, упражнения, права, выгрузка на базе][analytics-db], [страница и выгрузка в браузере][analytics-e2e], [вид страницы][analytics-spec] | Открыть выгрузку Excel на каждом языке. |

Сквозной сценарий [одним тестом на базе][acceptance-db] связывает папку, создание вне курса, подключение в курс, чтение в курсе, назначение человеку и группе, самостоятельное чтение, аналитику по местам и отключение от курса (результат курса не меняется); отдельные случаи проверяют права ролей (администратор, автор, чужой преподаватель, руководитель, сотрудник) и изоляцию организаций (список, запрос, назначение, ссылка, чтение, «Мои материалы»).

Сквозной сценарий в браузере не писался одним тестом: экраны проверены по шагам файлами выше (так же приняты «Тесты», PR 536), а цепочка данных проверена на настоящей базе.

[entity-db]: ../../../apps/api/src/integration/longread-entity.database.spec.ts
[api-db]: ../../../apps/api/src/integration/longread-entity-api.database.spec.ts
[entrypoints]: ../../../apps/e2e/tests/longread-entrypoints.spec.ts
[acceptance-db]: ../../../apps/api/src/integration/longread-acceptance.database.spec.ts
[progress-db]: ../../../apps/api/src/integration/longread-progress-place.database.spec.ts
[progress-e2e]: ../../../apps/e2e/tests/longread-progress.spec.ts
[files-db]: ../../../apps/api/src/integration/longread-files-exercises-place.database.spec.ts
[files-e2e]: ../../../apps/e2e/tests/longread-files.spec.ts
[exercises-e2e]: ../../../apps/e2e/tests/longread-exercises.spec.ts
[exercises-db]: ../../../apps/api/src/integration/longread-exercises.database.spec.ts
[folders-db]: ../../../apps/api/src/integration/longread-folders.database.spec.ts
[folders-e2e]: ../../../apps/e2e/tests/longread-folders.spec.ts
[editor-e2e]: ../../../apps/e2e/tests/longread-editor.spec.ts
[assign-db]: ../../../apps/api/src/integration/longread-assignments.database.spec.ts
[assign-e2e]: ../../../apps/e2e/tests/longread-assign.spec.ts
[manager-spec]: ../../../apps/web/src/app/ManagerLongreadsPage.spec.tsx
[materials-spec]: ../../../apps/web/src/app/LearnerMaterials.spec.tsx
[analytics-db]: ../../../apps/api/src/integration/longread-analytics.database.spec.ts
[analytics-e2e]: ../../../apps/e2e/tests/longread-analytics.spec.ts
[analytics-spec]: ../../../apps/web/src/features/longread-analytics/LongreadAnalyticsView.spec.tsx
