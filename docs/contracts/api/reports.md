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
