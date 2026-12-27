# Reports and analytics

> **Статус:** `CURRENT` human semantics / invariants of one area of the API. The index with every section title is [`../API_CONTRACTS.md`](../API_CONTRACTS.md); the API surface authority is the runtime OpenAPI plus controllers, as stated there.

Course and user analytics.

## Course and user analytics (PR 473)

Read-only, available to `admin`, `manager` and `instructor`; the counting rules live in one module,
`apps/api/src/modules/reports/course-analytics.ts`.

- `GET /reports/course-analytics` is one row per course; `GET /reports/course-analytics/courses/:courseId` is the course
  report (a summary and a row per assigned user); `GET /reports/course-analytics/users/:userId` is the user report
  (a summary and a row per assigned course with the certificate).
- Query filters: `from`/`to` (by the date an assignment was made), `departmentId` with `includeDescendants`, `groupId`,
  `managerId` (users in groups that manager leads), `courseIds` (comma-separated). An invalid or reversed period is a
  validation error.
- Scope: an admin sees the whole organization; a manager only users of their team (the same
  `OrganizationAccessScopeService` scope as `/reports/summary`); an instructor only the courses they teach. A course or user
  outside the scope answers 404 with no title or numbers.
- Population: every user a course is assigned to directly, through a group or a department (with descendants when set);
  cancelled and deleted assignments are ignored; a user with progress but no assignment is not counted. Position
  requirements and self-enrollment are not counted.
- Completed means every published lesson is completed or the assignment is marked completed. Test result is by the best
  completed attempt (highest percentage) of each published test, only attempts with `countsTowardResults`:
  `passed` (all tests passed), `failed` (some tried test not passed), `pending` (not tried), `no_test`.
- Time (`durationMinutes`) is calendar time from the first action to completion, not active reading time; the answer says
  `durationBasis: "calendar"`.
- The read is capped at 5000 (course, user) rows; `truncated: true` says the cap was hit.

The course list answer (`GET /reports/course-analytics`) also carries `filterOptions` (departments for an admin; groups and
their managers inside the viewer's scope; none for an instructor) and `courseOptions` (the courses the viewer may read),
so the screen can fill its filters without reading the department or group lists, which a manager or instructor may not.

### Custom user field filters (PR 502)

Checklist overview, item analytics, manager analytics, their exports, course analytics and course exports, and
`GET /reports/summary` accept `fieldFilters`, a URL-encoded JSON array of up to ten `[fieldKey, value]` pairs.
Each condition intersects the current organization and viewer scope. List option keys, booleans, ISO dates and
numbers compare by normalized value. Searchable text compares by literal substring. Archived fields, unknown
fields, and fields hidden from the viewer produce the same 400 response. An administrator can use any active
field of a supported type. A manager can use active fields visible to managers. Export audit entries omit values.

The checklist overview and course analytics accept `groupByField` with one visible field key. The summary tables
return one row per checklist or course and normalized field value, and include rows for employees without a value.
The course and employee details and the results summary expose the selected field as a column. CSV and XLSX use the same rows and localized
field and list labels. The existing row limits also apply to grouped exports.

### Screens (PR 474)

«Аналитика курсов» is one screen per role over this API: administrator `/admin/results/courses` (under «Результаты»),
manager `/manager/reports/courses`, instructor `/instructor/courses/analytics`. Each has the course table, a course report
at `…/course/:courseId` and an employee report at `…/user/:userId`; the employee report is also linked from the
administrator's user list. Filters live in the address (`from`, `to`, `course`, `departmentId`, `groupId`, `managerId`).
A reversed period is shown as a validation message and no request is sent; 403 and 404 answers are shown as «нет доступа» and
«не найден». On a phone the secondary columns open under the row's «Подробнее» button.

### Export of course analytics (PR 475)

`GET /reports/course-analytics/export?view=courses|course|user&format=csv|xlsx` (plus `courseId` for `course`, `userId`
for `user`, and the same filters as the screen) returns `{ filename, sheetName, csv, rows, rowCount }`. Roles and scope are
those of the reads: the export calls the same operations, so a file never holds what the viewer cannot see, and a course
or user outside the scope answers 404 with no audit entry. Headers, result words (`Сдал` / `Не сдал`), sheet name and
the note on how time is counted are in the language of the user (ru, en, kk, zh); time is `hh:mm`, dates are in the
user's time zone. CSV cells starting with `=`, `+`, `-` or `@` get a leading apostrophe. The `xlsx` file is built in the
browser from the same rows (grey header, frozen first row, widths; text stays text, no formulas). More than 5000 rows, or a
read cut by the row limit, is a 400 asking to narrow the filters. Every export writes one `course_report.exported` audit
entry with the kind, format, row count and filter ids, never names or results.

### Analysis of progress, ready reports and schedule (stage 27.12)

Screens: «Аналитика обучения» and «Конструктор отчётов» (`/admin/analytics`, `?tab=builder`), «Отчёты» `/admin/reports` with the tabs «На карте», «Анализ прогресса», «Готовые отчёты», «Сохранённые», «Расписание», «История выгрузок» (`?tab=`), «Карта проверок» `/admin/geo-map`.

- `GET /reports/progress?dimension=users|departments|groups|courses|tests` (+ `from`, `to`, `departmentId` with descendants, `groupId`, `managerId`, `courseIds`, `role`, `state=passed|failed|inProgress|notStarted|overdue`, `search`, `sort`, `direction`, `page`, `pageSize`, `lang`) returns `{ kpi, rows, total, columns, filterOptions, courseOptions, truncated }`. Numbers come from the (course, user) rows of the course analytics, cut at 5000 rows (`truncated`).
- `GET /reports/analytics-overview` (+ `from`, `to`, `courseIds`, `userId`, `tzOffset`) returns the KPI, the completions series (daily up to 45 days, otherwise weekly), by-department, overdue-by-course, ranking, the course table, `scoreBands`, `heatmap` (day × hour of completions) and `materialTypes`. Without a course or person filter the KPI counts the published courses and the active people of the viewer's scope.
- Library (administrator only): `GET /reports/library/templates?lang=` lists the 14 templates (`users`, `uact`, `inv`, `crs`, `ovr`, `asg`, `tsk`, `tst`, `chk`, `lr`, `crt`, `mat`, `dep`, `act`) with their columns; `POST /reports/library/run` returns `{ title, head, rows, truncated }`; `POST /reports/library/export` returns `{ filename, sheetName, rows, csv, rowCount }` and, for `format: pdf`, `pdf` (base64; the `.xlsx` is built in the browser, as for the course analytics). The export of the analysis of progress (`kind: progress`) is also allowed to a manager, over their team only. The export refuses a read cut by the row limit or over 5000 rows with 400.
- `config` of a view, a report and a timetable: `period` (`all`, `7`, `30`, `90`, `365`, `week`, `pweek`, `month`, `pmonth`, `year` — calendar weeks from Monday, UTC — and `custom` with both `from` and `to` days, start not after end), `dimension`, `departmentId`, `groupId`, `managerId`, `courseIds`, `role`, `state`, `search`, `sort`, `direction`, `columns`, `format`. A preset period is counted back from the moment the file is made, so a timetable always reports the latest days.
- Timetables (`frequency` `daily`, `weekly` Monday, `monthly` the 1st, at 09:00 of the owner's profile time zone; `format` `csv|xlsx|pdf`; `recipientEmail` — an active user of the organization, anything else is 400) are checked every ten minutes by the background worker (`BACKGROUND_JOBS_RUN_WORKER=true`, `ReportScheduleScheduler`). A run writes a `ReportRun` with trigger `schedule`, sends the in-app notification `report_ready` (`reportName`, `rowCount`) to the recipients, the owner and the mail recipient with the link `/admin/reports?tab=history`, and, when mail is configured, sends the file as an attachment to the mail recipient. The file is not stored. `POST /reports/library/schedules/:id/run` does the same at once.
- `GET /reports/library/history` returns the last 100 runs (name, kind, config, format, rows, trigger, who, when).

### Dashboards and the report builder (stage 28.6)

- `GET`/`PUT /reports/dashboards` (administrator, manager, instructor, mentor): the viewer's own layouts `{ activeId, boards: [{ id, name, order, sizes, hidden }] }`, at most 12, one row per person and organization (`AnalyticsBoards`).
- `POST /reports/builder?lang=` (`report.course.read`: administrator, manager, instructor) counts `{ ds: assign|results|users|mats, measure, dim, dim2, period: 0|30|90|180|365|custom, from, to, filterDim, filterValue, chart, top, sort }` and returns `{ records, total, previous, items, heat, filterValues }`. The rows are those of the viewer's scope, as in the course analytics.
- `GET`/`POST /reports/builder/saved`, `DELETE /reports/builder/saved/:id`: the viewer's own saved reports (`SavedReport` with kind `builder`; the library of ready reports never shows them).

### Administrator home and «Единый дашборд» (stage 27.13)

- `GET /reports/admin-home?from&to` (administrator only) returns the data of the home page: `onboarding` (structure, people, course, assignment), `kpi` (users with a 30-day running total, courses (all live courses and the published ones), completion with the monthly change, certificates), `series` (completions and assignments for the period, daily up to 45 days, otherwise weekly), `attention` (invited users, overdue assignments with up to 200 ids for reminders, draft courses), `funnel` (assigned, started, finished the course, certificates), `departments` (share of finished assignments, best first), `deadlines` (14 days ahead and overdue, 6 rows), `activity` (12 events) and `heatmap` (5 departments × 5 courses, average lesson progress). Completion is the share of finished assignments among all assignments that are not cancelled. The old `GET /reports/admin-dashboard` stays.
- `GET /reports/shell-counters` (administrator only, stage 28.1) returns the red numbers of the sidebar and the storage strip in one request: `invitedUsers` (users who have not signed in yet), `overdueAssignments`, `reviewsPending` (test attempts waiting for a manual check) and `storage` (`usedBytes`: course materials, checklist voice notes and checklist answer photos of the organization; `limitBytes`: 5 GB, or `STORAGE_LIMIT_BYTES`).
- `GET /reports/system-status` returns six quick checks (`api`, `database`, `storage`, `mail`, `antivirus`, `jobs`) with `state` `ok|warn|error|off`; one failing check never fails the answer.
- `GET /reports/bi/summary` (`biSummaryRead`: administrator, manager, instructor, mentor; a manager's numbers cover only their team) returns the tiles of «Единый дашборд» (completion, overdue, checks without remarks, violations in checks, outside the workplace zone, longread readings, certificates, employees: everyone who is not deleted, like the home page) and the departments (the units inside the structure; a flat structure shows all departments; the screen draws six at most); `GET /reports/bi/export/:dataset?lang=` (`learning`, `checks`, `structure`, `summary`) returns `{ head, rows, csv, filename }` for the browser and refuses a set over 5000 rows.
- The key for BI tools: `GET /reports/bi/access`, `POST /reports/bi/access/enable` (makes a new key `lmsbi_…`, the old one stops working, the key is shown once) and `POST /reports/bi/access/disable`. Only the SHA-256 of the key is stored (`BiAccessToken`). A BI tool reads `GET /bi/export/:dataset?format=json|csv` with `Authorization: Bearer lmsbi_…`; the key is read-only, belongs to the organization and never opens any other route. Both switches are written to the audit log (`bi_access.enabled`, `bi_access.disabled`).
