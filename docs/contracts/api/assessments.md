# Assessments (tests)

> **Статус:** `CURRENT` human semantics / invariants of one area of the API. The index with every section title is [`../API_CONTRACTS.md`](../API_CONTRACTS.md); the API surface authority is the runtime OpenAPI plus controllers, as stated there.

Placements, assignments, question types and grading, analytics and exports, survey mode, folders.

## Assessment placements (PR 522)

`POST /assessments` accepts an omitted `courseId` for an organization administrator.
`lessonId` requires a course. Existing course-bound clients can continue to create and attempt
assessments using their original course and lesson. The assessment response keeps the original
`courseId`, which is nullable. Edit questions and settings through the existing assessment endpoints.

Organization administrators use `GET /assessments/:id/placements` to list active placements,
`POST /assessments/:id/placements` with `{ courseId, lessonId?, longreadBlockId?, questionId? }`
to attach an existing assessment, and `DELETE /assessments/:id/placements/:placementId` to detach it.
A longread placement requires the target lesson, exercise block and a question from that assessment.
The block is updated in the draft and takes effect when published. Published longread versions keep
their frozen questions and results. Detaching preserves stored attempts and their placement IDs.

`POST /assessments/:id/attempts` takes optional `placementId` in the body.

`GET /assessments/:assessmentId/my-attempts` (plan 28.12, the roles that may read a test) answers `{ questionCount, attempts }` with the caller's own attempts that count towards results, newest first: `{ id, status, score, maxScore, percentage, passed, startedAt, completedAt, createdAt }`. It never returns another person's attempts, whatever the roles of the caller; a kiosk session may call it.
The timed start endpoint takes it in the query string. Omission selects the original placement
for older assessments or standalone mode for assessments created without a course.
Explicit standalone submission uses JSON `null`, and timed start uses `?placementId=standalone`.
An explicit course or lesson placement uses its UUID. Exercise blocks use the longread endpoints.
Attempts and results can be filtered by `?placementId=<uuid>` or `?placementId=standalone`.
Omitting the filter returns results across places. Course analytics uses attempts recorded
against the course and excludes attempts tied to a longread revision. Course progress and
certificate issuance use the recorded course. Standalone attempts have no course and do
not issue course certificates.

## Assessment analytics (PR 533)

`GET /assessments/:assessmentId/analytics` uses the assessment-attempt read policy and
the existing course and manager team scopes. Only completed attempts counted toward
results are included. Query filters are `place` (`all`, `standalone`, `course`, `longread`),
`from` and `to` (inclusive UTC dates), `departmentId`, `groupId`, `userId`, and `attemptId`.
`page` selects a 25-row page of attempt details. Card totals cover all matching attempts.
The place counters apply the other filters before the place selection, so the combined
counter is the sum of the three places. An attempt tied to a longread revision is
counted under longread even when the revision belongs to a course.

`GET /assessment-analytics/layout` returns `{ cards }` for the caller.
`PUT /assessment-analytics/layout` replaces it with the submitted ordered array of
unique `{ id, enabled }` entries and returns `{ cards }`. Both routes use the same
assessment-attempt read policy. The layout is scoped by user and organization.

## Survey mode of a test (PR 540)

An assessment has `mode`: `graded` (default) or `survey`; `POST /assessments` and `PATCH /assessments/:id` accept it, the editor
`settings.mode` is optional (a draft without it keeps the current mode), and `GET /assessments/*`, the library and
`GET /assessments/standalone/mine` return it. A survey must be standalone: setting `survey` on an assessment that has a course, a
lesson or a placement, or placing a survey in a course, answers 400; changing the mode after any attempt answers 409. A survey offers
`single_choice`, `multiple_choice` and `short_answer` questions only (400 otherwise) and is published without correct options.

Attempts of a survey (`POST /assessments/:assessmentId/attempts`) store the answers as given: `score`, `maxScore` and `percentage` are
0, `passed` is `false`, no answer is `isCorrect` or `reviewPending`, no certificate and no result notification are created, and
`POST /assessments/:assessmentId/attempts/answer` returns no correctness. The attempt result carries `assessment.mode`.
The library `passRate` of a survey is `null`; surveys are left out of the learner and team averages and of the folder summary export.

`GET /assessments/:assessmentId/survey-report` (assessment-attempt read policy, team scope for managers) answers
`{ assessment: { id, title }, respondents, questions: [{ id, type, title, answered, options: [{ id, text, count, percent }],
texts: [{ attemptId, name, text }] }], rows }`; answers are tied to the employee (a survey is not anonymous). 404 for a test that is
not a survey. `GET /assessments/:assessmentId/survey-report/export?format=xlsx|pdf&locale=en|ru|kk|zh` returns the same data as a file,
one row per respondent and one column per question.

## Assessment analytics exports (PR 534)

`POST /assessments/:assessmentId/analytics/exports` accepts `{ format, view, locale, filters }`.
Formats are `xlsx` and `pdf`. Views are `results`, `questions`, and `folder`.
Locales are `en`, `ru`, `kk`, and `zh`. Use the analytics filters above in the
`filters` object. The export includes every matching row regardless of `page`.
The folder view covers assessments directly in the selected assessment's folder and
returns 404 if the assessment has no active folder.

A synchronous response is a `200` attachment with the requested file's media type.
A queued response is `202` with `{ statusUrl }`. Poll that URL with `GET` to
receive `{ state }`, where state is `pending`, `failed`, or `completed`. A completed
response includes `downloadUrl`. An authenticated `GET` to that URL returns the
attachment. Job URLs are relative to the API base and are available for up to 24 hours.

All three routes use the assessment-attempt read policy and the analytics course and
team scopes. Only the requesting user can read the job in its organization. The file
route rechecks access to the exported assessments and attempts and returns 404 if the
file is unavailable or the caller can no longer read its contents.

## Standalone assessment assignments (PR 523)

Who may assign a test (PR 584): the administrator, the test's author, a manager (only to their own
team: recipients outside it are skipped, and a user target outside it answers 404) and the roles
(`instructor`, `manager`) and named staff the author chose with `PUT /assessments/:id/standalone/grants`
body `{ roles, userIds }` (`GET` reads them; only the administrator and the author may call either;
others get 403). A manager who is neither author nor named may assign but not create a link.

`POST /assessments/:id/standalone/assignments` works for a published assessment
created without a course. The body is `{ target: "user" | "group" | "department", targetId, dueAt }`.
Group membership and primary department membership, including descendants, are expanded at
assignment time. Repeating a request with the same deadline leaves each employee's assignment
and notifications unchanged. Changing the deadline updates the existing assignment.

`GET /assessments/standalone/mine` lists the caller's standalone assignments and published
course tests, with the nearest deadlines first and only the caller's attempts. The in-app
reminder runs through the background worker in the 24 hours before the deadline for employees
without a passing attempt. A deadline is advisory.

Whoever may assign with a link right (see above) creates or rotates a link with `POST /assessments/:id/standalone/link` and revoke
it with `DELETE` on the same path. Only the digest is stored. A signed-in employee from the
same organization may supply the token as `?token=` on quiz, timed start and submission
requests. Rotation and revocation invalidate the old token. An employee with a direct
assignment can still open the test from their list. Results use the existing standalone
filter and team scope for managers.

## Assessment question types and server grading (PR 388)

The existing `Assessment` question, quiz, preview, attempt, result, report and certificate endpoints
remain the only assessment system. No new route or role is introduced. Author access still uses
the existing organization/assigned-course guards; learners cannot read author question/option endpoints.

`single_choice`, `multiple_choice` and legacy `true_false` retain their existing option UUID protocol:
`{questionId, selectedOptionId}` or `{questionId, selectedOptionIds}`. An option ID identifies the
choice independently of randomized display order, rather than indexing into an answer key.
Multiple-choice IDs must be a nonempty duplicate-free set belonging to that question. `isCorrect`
means exact set equality in every scoring mode; legacy integer scores and rounding remain unchanged.

New definitions are stored in nullable `AssessmentQuestion.definition`. Author create/PATCH accepts
the following strict JSON shapes; the nested `type` must match the question's outer `type`.
PATCH validates the resulting type/definition together and writes both atomically. Switching from
a defined type to a legacy option type requires explicitly clearing `definition: null`.

| Type | Author-only `definition` | Submitted `response` (alongside `questionId`) |
| --- | --- | --- |
| `true_false` (typed form) | `{type:"true_false",correctAnswer:false}` | `{type:"true_false",value:false}` |
| `matching` | `{type:"matching",left:[{id,text}],right:[{id,text}],correctPairs:[{leftId,rightId}]}` | `{type:"matching",pairs:[{leftId,rightId}]}` |
| `ordering` | `{type:"ordering",items:[{id,text}],correctOrder:[id]}` | `{type:"ordering",itemIds:[id]}` |
| `fill_blank` | `{type:"fill_blank",blanks:[{id,acceptedAnswers:[string]}],caseSensitive,whitespace}` | `{type:"fill_blank",blanks:[{blankId,value}]}` |
| `short_answer` | `{type:"short_answer",acceptedAnswers:[string],caseSensitive,whitespace}` | `{type:"short_answer",text:string}` |
| `image_drop` (PR 539) | `{type:"image_drop",background:material,objects:[{id,text}],zones:[{id,shape:"rect"\|"ellipse",x,y,width,height}],correctPairs:[{zoneId,objectId}]}` | `{type:"image_drop",placements:[{zoneId,objectId}]}` |
| `card_sort` (PR 539) | `{type:"card_sort",categories:[{id,text}],cards:[{id,text,image?}],correctPlacements:[{cardId,categoryId}]}` | `{type:"card_sort",placements:[{cardId,categoryId}]}` |
| `hotspot` (stage 28.11) | `{type:"hotspot",background:material,zones:[{id,shape,x,y,width,height,points?}]}` | `{type:"hotspot",point:{x,y}}` |
| `numeric` (stage 28.11) | `{type:"numeric",answer,tolerance,unit?}` | `{type:"numeric",value}` |

PR 539: `image_drop` and `card_sort` are two more defined types (migration `20261128140000_assessment_image_drop_card_sort`
adds the enum values and extends the typed-response check). `background` and a card `image` are the stored string of an
uploaded assessment image (the same format as a question material; links are refused). Zone `x`, `y`, `width`, `height` are
percentages of the picture (0–100, at least 2 wide/high, inside the picture); there are 1–30 zones and 1–30 objects, every zone
has exactly one correct object, one object may be correct for several zones, and an object may be correct for none (a
distractor). `card_sort` has 2–4 categories and 2–50 cards, a card has text, an image or both, and each card has exactly one
correct category. A learner's answer must place every zone/card exactly once; the score is the share of correct zones/cards in
the proportional modes and all-or-nothing otherwise. Drafts may be incomplete. The learner projection carries the background,
objects (shuffled), zones, categories and cards (shuffled), never `correctPairs` or `correctPlacements`. Matching accepts extra
right-hand answers that belong to no pair: every left item has its own answer, an answer is used at most once, and the right
list may be longer than the left list.

Matching and ordering require 2–50 items, unique IDs (1–64 ASCII letters, digits, `_`, `-`),
and a full bijection/permutation using only the definition's IDs. Matching has one correct right item per left item
(extra right items are allowed since PR 539). Fill-blank requires 1–50 unique blank IDs and an entry for every blank; empty submitted text
is a valid wrong answer. Short answer and each blank allow 1–50 distinct, nonempty normalized answer
variants; each variant/submitted text has at most 4000 UTF-16 code units. Display item text is at most
2000 characters. Text must be well-formed Unicode without NUL (the PostgreSQL JSONB constraint).
Type/ID substitution, duplicate items, missing/foreign items, unknown fields and
multiple answer formats are rejected before any attempt/result/certificate is written. The client
cannot submit `score`, `isCorrect` or an answer key. Defined questions do not use option CRUD.

Boolean values are actual JSON booleans (including `false`), never strings or numeric coercions.
Legacy true/false questions without a definition still require their existing selected-option UUID;
the API does not guess boolean meaning from localized option text or position.

Text comparison always normalizes Unicode to NFC. `caseSensitive:false` then uses locale-independent
Unicode lowercase; punctuation/diacritics are preserved, with no fuzzy matching. `whitespace` is
required and is one of `exact` (preserve spaces), `trim` (trim ends only), `collapse` (trim ends and
replace runs of JavaScript Unicode whitespace with one ASCII space). An author must choose both
policies explicitly. Variants which become identical or empty under that policy are rejected.

For a defined composite question let `N` be the number of pairs/positions/blanks and `C` the number
correct. Every response must still be structurally complete; partial credit never legitimizes a
malformed response. Ordering compares the item at each position, not edit distance or adjacent pairs.

| Scoring mode | Defined matching/ordering/fill-blank score for `P` points |
| --- | --- |
| `all_or_nothing` | `P` if `C=N`, otherwise `0` |
| `proportional` | `round(P*C/N)` |
| `proportional_with_penalty` | `round(P*max(0,C-(N-C))/N)` |
| `per_option` | `round(P*C/N)` — each complete pair/position/blank is one judgment |

Atomic boolean and short-answer questions use all-or-nothing in all four modes, consistent with
legacy single/boolean grading. Scores are bounded to `0..P`, stored as integers; percentage/pass,
reports and certificate issuance continue through the existing attempt service. Rounded partial
credit may equal `P` for small weights while `isCorrect` remains false. No historical score is
recomputed when this migration runs or new question types are added.

`GET /assessments/:assessmentId/quiz` explicitly projects public definitions: matching left/right
items, ordering items, blank IDs and text policy. It never emits `correctPairs`, `correctOrder`,
`acceptedAnswers`, `correctAnswer` or `isCorrect`. Item presentation is shuffled deterministically
per learner even when question randomization is off; the ordering key is independent of display order.
Author preview runs the same grader and writes no attempt/progress/certificate. Completed result
detail includes the learner's typed `response`; `correctDefinition` is exposed only when the attempt
is completed **and** `showCorrectAnswers` is enabled. In-progress results never expose answer keys.

PR 388 supplies API and grading. The existing option-only taking/editor/preview forms display an
explicit unsupported-question state rather than interpreting a new type as a radio question or
starting a timed attempt. Their existing three option-based types continue unchanged. The seven-type
longread editor/reader integration and immutable question snapshots are described in PR 389 below; PR 388 grades
against the server's current persisted question, as existing standalone assessments do.

## Test limits, topics and new question types (stage 28.11)

**Question types.** `hotspot` is answered by a place on the picture: `x`, `y` are percentages of it; the answer is right inside
any of 1–10 zones. The learner projection carries only `background`, never the zones. `numeric` is right within
`answer ± tolerance` (equal numbers that differ only by floating-point rounding count as equal); the projection carries only
`unit`. Both are all-or-nothing in every scoring mode. Migration `20261231101100_assessment_tests_stage_28_11`.

**Topic.** A question may carry `topic` (up to 80 characters). Results and the review group answers by topic; a topic with less
than 70 % right answers is marked weak. `GET /assessments/:assessmentId/analytics` returns `topics: [{name,total,correct}]`,
weakest first, and the analytics layout accepts the card `topics`.

**Policy** (`assessment.policy`): `questionSeconds` (5–3600) locks answers and asks one question at a time;
`retakeMistakesOnly` makes a new attempt after a failed one ask only what was answered wrong; `trackPageLeaves` records
returns to the page.

- `POST /attempts/:id/question` (own running attempt) starts the time of the question on screen and returns `{secondsLeft}`.
  Opening it again does not give the time back. An answer sent more than 10 seconds after the time ran out is kept as
  `{questionId, timedOut: true}`: no score, shown as «time ran out».
- `POST /attempts/:id/page-leave` `{awaySeconds: 0..86400}` adds one leave; `{recorded:false}` when the test does not record
  them. The attempt report (screen and PDF) shows the count and the time away. Both calls need `assessmentAttemptsCreate`.
- With `retakeMistakesOnly` the right answers of the last failed attempt that are still right for the current questions are
  counted again: the start response omits those questions and returns `carriedCount`. If every question would be carried, the
  whole test is taken again.

## Assessment folders (PR 524)

Assessment lists and detail responses include `folderId` (null means root) and
`isLongreadExercise`. Assessments created by longread exercises stay at the root.
Attaching an existing assessment to a longread through a placement does not change
its origin. Moving a test between folders preserves its course, lesson and placements.
Tests created through the existing API start at the root.

The folder endpoints use `assessment.author` and derive the organization from the
authenticated request. The folder structure is shared among authors in that organization.
For course-scoped instructors, test counts and bulk test operations cover only assigned
courses. Folder removal and its preview return 403 if the subtree contains an active
test outside those courses. Foreign and deleted folders are treated as missing.

| Endpoint | Contract |
| --- | --- |
| `GET /assessment-folders` | Returns `{ folders, assessmentCount, rootAssessmentCount }`. The flat tree uses `parentId` and each row includes `id`, `name`, `createdBy`, timestamps, `childFolderCount`, direct `assessmentCount` and recursive `totalAssessmentCount`. Counts exclude soft-deleted tests. |
| `POST /assessment-folders` | Accepts `{ name, color?, parentId?, visibleToStaff?, accessRoles?, sharedUserIds? }`. Omit the parent or pass null for the root. Returns the created folder. Access (PR 576): `visibleToStaff` (all employees), `accessRoles` (`manager`, `instructor`, `mentor`; emptied when `visibleToStaff` is true) and `sharedUserIds` (employees by name); with none of them only the creator and administrators see the folder. A folder closed to the caller, and the tests inside it, are not listed, and a direct request for it returns 404; a visible folder can be changed only by its creator or an administrator (403). |
| `GET /assessment-folders/share-candidates?search=` | Active staff of the organization a folder can be opened to by name: `[{ id, name }]`, at most 30. |
| `PATCH /assessment-folders/:id` | Accepts `{ name?, color?, parentId?, visibleToStaff?, accessRoles?, sharedUserIds? }`. Omitted fields keep their values and a null parent moves the folder to the root. Returns the updated folder. |
| `GET /assessment-folders/:id/delete-impact` | Returns `{ folders, movedToRoot: [{ id, title }] }`, including the selected folder and all its descendants. |
| `DELETE /assessment-folders/:id` | Soft-deletes the subtree and returns the same impact shape, recalculated atomically. Its tests move to the root with their status, questions and attempts preserved. |
| `POST /assessment-folders/bulk` | Accepts `{ kind: 'folder' \| 'assessment', action: 'move' \| 'delete', ids, parentId? }`. Move requires `parentId` (null for root). Delete accepts no destination. |

Folder names are trimmed, 1–200 characters and case-insensitively unique among
active siblings (409 on conflict). Folders support five levels from the root.
Cycles and moves that would exceed the limit return 400.

Bulk accepts 1–100 UUIDs. The result is `{ action, kind, done, skipped, results }`,
with one result per distinct ID in input order. Done rows contain
`{ id, result: 'done' }` and folder deletions also include `impact`. Skipped rows
contain `{ id, result: 'skipped', reason }`. Reasons are `not_found`, `forbidden`,
`name_conflict`, `too_deep`, `cycle`, `already_in_folder`, `covered_by_parent`,
`longread_exercise` and `attempt_in_progress`. Ancestor deletions cover selected
descendants. Deleting tests explicitly uses the existing soft-delete rules,
including the check for an attempt in progress.

The assessment folder response also includes `color`. Create and update accept
`purple`, `green`, `blue`, `orange`, `pink` and `gray`. The default is
`purple`. Omitting color on update keeps the existing value.

### Library folders: courses and assignments (PR 581)

One folder tree per section: `scope` is `course`, `assignment`, `material` (PR 582) or `longread` (PR 550). Folders are stored in `library_folders`
(organization, scope, parent, name, colour). `Course.folderId` and `Assignment.folderId` are optional; a null
value means the root, so all existing courses and assignments stay in the root.

| Endpoint | Contract |
| --- | --- |
| `GET /library-folders?scope=` | Returns `{ folders, itemCount, rootItemCount }`. Each folder has `id`, `name`, `parentId`, `color`, `childFolderCount`, direct `itemCount` and recursive `totalItemCount`. |
| `POST /library-folders` | Accepts `{ scope, name, color?, parentId?, visibleToStaff?, accessRoles?, sharedUserIds? }`. Returns the created folder. Access rules are the same as for `/assessment-folders` (PR 576); folders and their items that are closed to the caller are not listed or counted. |
| `GET /library-folders/share-candidates?scope=&search=` | Active staff a folder can be opened to by name: `[{ id, name }]`. |
| `PATCH /library-folders/:id` | Accepts `{ name?, color?, parentId?, visibleToStaff?, accessRoles?, sharedUserIds? }` (rename, recolour, move, change access). |
| `GET /library-folders/:id/delete-impact` | Returns `{ folders, movedToRoot: [{ id, title }] }` for the folder and its subtree. For assignments the title is the course title. |
| `DELETE /library-folders/:id` | Soft-deletes the subtree. Its courses or assignments move to the root and are never deleted. |
| `POST /library-folders/bulk` | Accepts `{ kind: 'folder' \| 'item', action: 'move' \| 'delete', ids, parentId? }`, 1–100 ids. Delete is for folders only. Result rows follow the assessment folder bulk contract. |

Folder rules are shared with checklists and tests: names are unique among siblings without regard to case,
five levels at most, no cycles (400 for depth or cycle, 409 for a duplicate name).
`GET /courses` and `GET /assignments` accept `folderId` (a UUID, or `root` for items outside any folder).
`POST /courses` and `POST /assignments` accept `folderId`; a folder of another scope, another organization or a
deleted one answers 404. Moving a course or an assignment is done through the bulk route.

### Material library (PR 582)

A material may exist without a course (`CourseMaterial.courseId` is null), lie in a `material` folder (`folderId`) and be
connected to courses and lessons through `course_material_links` (one link per material and course, optional lesson).
A material created inside a course keeps that course as its own place; no data was moved and no link rows were created
for it, so old links and downloads work as before.

| Endpoint | Contract |
| --- | --- |
| `GET /material-library?folderId=` | Standalone materials of the organization (`folderId` is a UUID or `root`; omitted returns all, at most 500). Each row has the material fields, `folderId`, `courseId` and `usedIn: [{ courseId, courseTitle }]`. |
| `POST /material-library` | Accepts `{ title, kind, fileUrl?, description?, folderId?, slug? }` and creates a material without a course; the slug is generated when omitted. Administrators only (403 otherwise). A file is attached with the existing `POST /materials/:id/file`. |
| `GET /open-materials` | Portal «Материалы»: every non-archived library material open to the caller (at most 500). Left out: a material in a folder closed to the caller, one that lives only in courses closed to them (narrowed to chosen people, not published or deleted), a file rejected by the security check. `ready` is false for a file that is not uploaded or not checked yet and for a link without an address. The storage key is never returned. Roles as `courseMaterialsRead`, catalog action `material.read`. |
| `GET /open-materials/:id/download` | `{ url, expiresIn }` for a material of that list, under the same rules (404 otherwise). |
| `GET /materials/:id/usage` | Returns `{ places: [{ courseId, courseTitle, lessonId, lessonTitle, own }] }`. The UI uses it to warn before deleting. |
| `POST /courses/:courseId/materials/connect` | Accepts `{ materialId, lessonId? }`. Creates or updates the link (404 for a foreign or missing material, lesson or course; 409 if the material already belongs to this course; 403 when an instructor tries to connect a material of another course). |
| `DELETE /courses/:courseId/materials/:materialId/connection` | Removes the link only; the material stays in the library (404 when not connected). |

`GET /courses/:courseId/materials` returns the course's own materials and the connected ones; a connected row has
`connected: true` and the `lessonId` of its link. `DELETE /materials/:id` also removes the links. Malware scan states,
storage keys and download rules are unchanged. Moving materials between folders uses `POST /library-folders/bulk`
with `scope: 'material'` (administrators only).

### Assessment author library (PR 526)

`GET /assessments/library` requires `assessment.author`. The response contains
`items`, `total`, `page` and `pageSize`. It accepts `search` (case-insensitive
title substring), `status`, `courseId` (UUID or `standalone`), `folderId`
(UUID or `root`), `mine=true`, and `attempts=with|without`. Omit the folder
filter to search all folders. The default page is 1 and the page size is 25
(maximum 100). Set `sort` to `createdAt`, `title`, `course`, `status`,
`questions`, `attempts`, `passRate` or `lastAttemptAt` and `direction` to
`asc` or `desc`. The default order is newest first, with the assessment ID
as a tiebreaker. The legacy `GET /assessments` response remains an array.

Each row includes its course title, active question count, results-eligible
attempt count (including attempts in progress), rounded pass rate among
completed eligible attempts (null if none), and latest eligible attempt start.
Instructor rows and attempts respect course scope. The same eligible attempt
predicate selects the with/without attempts filter. Older tests without a
recorded author are excluded by `mine=true`.

`POST /assessments/:id/copy` requires `assessment.author` and source course
access. It creates a draft owned by the caller with an independent slug, settings
and active questions and options. It preserves the source folder and course
and excludes attempts, assignment links, and placements. Copies of longread
exercises are regular tests without a longread lesson binding.

### Assessment editor (PR 527)

`GET /assessments/:id/editor` returns the assessment, its canonical questions,
a saved editor draft when present, placements, standalone assignments and
`hasAttempts` for the editor confirmation.
The route requires assessment author access and permission to read questions
and answer options at the applicable course scope.

`PATCH /assessments/:id/editor` accepts the last observed `revision` (the
assessment's `updatedAt`), an `action` of `save`, `publish`, `archive` or `draft`,
`confirmPublished`, and `content` with settings and ordered questions and options.
The route requires author, question edit and option edit access. On a published
test, `save` stores an author draft. `publish` validates the submitted
questions and applies their order and settings in one transaction. Updates to a
published test require confirmation. The `draft` action applies the content and
returns the test to draft status. A stale revision returns HTTP 409.

Publishing archives omitted questions and updates all course placements of the
test. Published longread exercises receive a new version, while reading sessions
already bound to a version stay on that version. The organization audit log
records the editor, changed setting names and added, modified or archived questions.
For published tests with attempts, direct question and option writes return 409
and changes must go through the editor confirmation.
Active attempts with a snapshot may finish against their saved questions while a
question-only edit is published. Changing assessment settings during an active
attempt, or publishing while a legacy active attempt lacks a snapshot, returns 409.

The learner draft start endpoint returns the questions from the attempt snapshot
without answer keys. Grading uses the same snapshot. Completed result detail
uses frozen questions, answers and result display settings where available.

PR 542 (soft co-editing): `POST /assessments/:id/editor/presence` is a heartbeat the open editor sends every 30 seconds (same access as opening the editor); it answers `{ editors: [{ userId, name, lastSeenAt }] }` with the other people who sent a heartbeat in the last 90 seconds, and `DELETE /assessments/:id/editor/presence` removes the caller's own heartbeat when the editor closes. The warning never blocks saving: the `revision` check of `PATCH /assessments/:id/editor` stays the guard and answers 409 to a stale revision, after which the page offers "Load changes". `GET` and `PUT /assessments/:id/co-authors` (body `{ userIds }`, up to 50 instructors of the organization) read and replace the co-authors; only the administrator and the author may call them, everyone else gets 403. A co-author may open and save the editor of that test whatever its course and sees it in the library.

PR 544 (feedback form of a test): `GET` and `PUT /assessments/:id/feedback` (editor access, as for `/assessments/:id/editor`) read and replace the form of the test: `{ enabled, title, thanks, required, questions }`. A question has an `id`, a `text`, `required` and a `type`: `stars` (1 to 5), `scale` (`max` 5 or 10), `yes_no`, `choice` (`options`, at least two, and `multiple`) or `text`; a form has at most 20 questions and an enabled form needs at least one. A survey (`mode: survey`) takes no form (400). Saving does not go through the editor draft and does not change the questions, the score or the attempts. `GET /assessment-feedback-templates` lists the templates of the organization; `POST` creates one from `{ name, description, form }`, `PUT /assessment-feedback-templates/:id` replaces it, `POST /assessment-feedback-templates/:id/copy` (`{ name }`) copies it with new question ids and `DELETE` removes it (soft). Applying a template to a test is a copy made by the client, so a later change of the template never changes a test. After a test the employee reads `GET /attempts/:id/feedback` (own attempt only; `{ enabled: false }` when there is no form, the attempt is still open or the test is a survey, otherwise `{ enabled: true, submitted, form }`) and sends `POST /attempts/:id/feedback` with `{ answers: { [questionId]: number | boolean | string | string[] } }`; an answer that does not fit its question or a missing answer to a required question is 400, a second send is 409. The answers are kept with the attempt, the employee and the form as the employee saw it, and never reach the score, the pass rate or the certificate. `GET /assessments/:assessmentId/feedback-report` (assessment-attempt read policy, team scope for managers) answers the report of the form apart from the analytics of the test: `{ assessment, enabled, respondents, average, questions: [{ id, type, text, answered, average, max, options: [{ key, label, count, percent }], texts: [{ attemptId, name, text }] }], byDate, byDepartment, rows }`; `byDate` and `byDepartment` hold counts and means only, `rows` names every person who answered with their answers.

PR 571 (report of one attempt): `GET /attempts/:id/report` answers the report of a finished attempt of a test (not of a survey): `{ attempt: { id, status, passed, score, maxScore, percentage, startedAt, completedAt, durationSeconds, correct, total, passingScore, number, of }, assessment, employee: { id, name, email, department }, organization: { name }, scoring, changedSince, questions: [{ id, number, type, title, text, points, score, status, options: [{ id, text, correct, selected }], rows: [{ index, label, given, expected, right }], comment }] }`. The numbers are the ones of the attempt itself, so they match the attempt list and the analytics. The questions come from the copy kept with the attempt (the test as the employee saw it); `changedSince` is true when the test was edited after the attempt. `scoring` is `all_or_nothing` or `partial`, the setting the attempt was scored with. `GET /attempts/:id/report/pdf?locale=en|ru|kk|zh` answers the same report as a PDF (A4, page numbers, organization and date in the footer). Both calls are open only to the administrator of the organization, the creator of the test (`createdBy`) and the instructors of the test's course; a manager, the employee and everyone else get 404, so a direct link tells nothing about the attempt. `GET` and `PUT /assessments/:id/creator` (`{ userId }`, an administrator or instructor of the organization, or `null`) read and change the creator of a test, for tests created before the field was filled in; only an administrator may call them (403 otherwise). `policy.multipleAnswerScoring` (`all_or_nothing`, the default, or `partial`) of a test makes a multiple-choice question that has the default scoring mode give the share of right choices minus the wrong ones (not below zero); a question whose author picked a mode of its own keeps it. It is read when the answers are graded, so attempts already saved are never recalculated.

`POST /assessments/:id/editor/preview` accepts editor content, question IDs and
answers and returns grades without recording an attempt. It requires author and
source course access. The author library exposes `hasUnpublishedChanges`.
Copying a test with a saved author draft uses that draft's content.

### Typed questions in the assessment editor (PR 528)

The editor writes the selected question type, its definition or choice options,
its scoring mode, and optional image references in the existing editor payload.
The standard taking screen sends `response` for defined questions and option IDs
for legacy choices, including existing option-based true/false questions.
Quiz and result views use the public definition to show response labels. Answer keys
in the result still require a completed attempt and enabled correct-answer feedback.

### Assessment settings (PR 529)

`POST /assessments` accepts an optional `policy`. `PATCH /assessments/:id/editor`
accepts the same object under `content.settings.policy`; publishing applies it together
with the questions. Question objects can include `correctFeedback` and
`incorrectFeedback`. New or changed limits are 1–10 attempts and 1–600 minutes.
An omitted limit remains unlimited and existing larger limits can be retained.

`policy` supports UTC ISO timestamps `opensAt` (inclusive) and `closesAt` (exclusive),
`cooldownHours` after completion, and `attemptPolicy` of `best`, `latest` or
`average`. Access and cooldown violations return HTTP 400. Each learner's result
uses completed attempts in the same placement. Averages are rounded to the nearest
percentage point. Result endpoints include `effectiveResult` alongside the individual
attempt score. Assessment-issued certificates store the passing result used at issuance.

`answerVisibility` is `never`, `submitted` or `last`. The last mode reveals keys
once the learner completes the configured number of attempts. On an unlimited test
the last mode keeps keys hidden. `showFeedback` independently controls feedback.
`incorrectAnswer` can reveal the key for a wrong answer `immediate`ly or in
the `review`, independently of the general answer visibility.

`oneQuestion` controls the presentation. `preventBacktracking` and immediate reveal
require sequentially locked answers. The learner starts or resumes with
`POST /assessments/:id/attempts/start` and sends `{ attemptId, answer }` to
`POST /assessments/:id/attempts/answer` for the current question. Retries return the
committed answer for that attempt. Final submission includes the attempt ID and uses
the locked answers. `gameMode` (stage 28.11, used with `incorrectAnswer: immediate`) adds three lives and a combo:
after the third wrong answer no new answer is accepted, the attempt is submitted with what was answered, unanswered
questions bring no points but stay in the maximum, and a resumed start returns `marks` (question id to right or wrong).
The optional placement
and standalone token query parameters follow the start endpoint. These settings apply
to standard test attempts. Longread exercises continue to use their versioned policy.

### Assessment question bank (PR 530)

Authors can search their organization's question bank with
`GET /question-bank?search=&folderId=&page=` (50 entries a page; the answer carries `total`, `page` and `pageSize`). Creating a folder, adding a question and
importing rows use `POST /question-bank/folders`, `POST /question-bank` and
`POST /question-bank/import`. The editor reads the workbook locally and submits
`{ folderId, rows: [{ row, content }] }`. The API returns the imported count and
the original worksheet row numbers whose question content failed validation.

`GET /question-bank/:id/usage` returns the assessments, courses and longreads
that use the question, plus a confirmation token. `PATCH /question-bank/:id`
requires `{ content, confirmation }` and returns HTTP 409 if the question or
its usage changed since confirmation. The shared edit updates the linked
questions and creates new published longread revisions where needed.

`POST /assessments/:assessmentId/question-bank/:id` attaches the question to
the assessment. `POST /questions/:id/detach-bank` keeps the current content as
a local question. Both routes apply the corresponding course resource scope.

`POST /assessments/:assessmentId/question-bank-sample` configures a folder and
sample size with `{ folderId, size }`. For a sampled assessment, the start
endpoint returns the fixed questions for that attempt with the answer keys
removed. The learner submits with the issued attempt ID. Grading and review
use the persisted question snapshot, including after bank edits.

### Manual review of short answers (PR 531)

A `short_answer` question definition accepts `manualReview: true`. Accepted
answers may be empty in this mode. When provided, the reference answers do
not affect the grade. The definition and point limit are frozen with each
submitted answer.

- `GET /assessment-reviews` lists pending answers visible to the caller, with
  optional `assessmentId` or `assessment` (title), `departmentId` or `department`
  (name), `dueBefore` (ISO timestamp), `answerId` and `after` (page cursor).
  The response returns `answers` and a nullable `next` cursor.
- `POST /assessment-reviews/:id` accepts `{ score, comment }`. The score is an
  integer from zero to the frozen question's point limit. The comment is plain
  text up to 4000 characters. The response returns the attempt status. A
  repeated decision or an answer outside the caller's write scope returns 404.
- `POST /assessment-reviews/:id/return` accepts `{ comment }` (required, up to
  4000 characters) and sends the learner's pending attempt back: the attempt is
  `in_progress` again with the answers as a draft, and the learner gets an
  `assessment_returned` notification. A longread-embedded attempt returns 400.
- A submitted attempt remains `pending_review` until every manual answer is
  graded. Pending attempts consume a retry and are excluded from final
  results and certificate issuance. Longread gates and test finalization
  wait for the pending component review. Finalization records the score and
  sends the employee a notification in the same transaction.
- Review is due 48 hours after submission. The background jobs worker checks
  hourly and sends one in-app reminder per overdue attempt to the author or
  an eligible reviewer. The reminder requires the configured jobs backend.

### Resuming learner assessments (PR 532)

The learner client starts or resumes a server attempt with
`POST /assessments/:id/attempts/start?draft=true`, including for untimed tests.
The response carries saved responses in `lockedAnswers`. For editable tests,
`POST /assessments/:id/attempts/answer` replaces the draft response for one
question, accepts partial matching and ordering responses, and accepts
`{ questionId, clear: true }` to clear a response. For tests that lock answers,
the endpoint still commits in order and applies the configured feedback policy.

The client submits using the attempt ID. Repeating a completed submission
returns the same attempt. At the time limit the client looks up the same
attempt with `draft=true&resume=<attemptId>`, which finalizes an expired
attempt on the server. The lookup is scoped to the caller and placement.

### Assessment materials (PR 537)

The assessment description, question and answer option accept an optional nullable `material` field in the editor API. The question and option fields also apply to question bank and longread exercise writes. The field contains a JSON-encoded record. A `link` write accepts `url` (an HTTPS address or one iframe), `caption` and `alt`. The server stores a canonical URL, provider and identifier. An image uses `kind: "file"` and an opaque `fileId`, with the same optional text fields. A null clears the attachment. Legacy image URLs remain supported. Question and option materials are copied into attempt and longread snapshots.

The learner browser embeds YouTube, Vimeo, Google Drive file previews, OneDrive embed URLs with a resource ID and SharePoint `embed.aspx` URLs with a file identifier. Other HTTPS addresses, including provider share links without a usable embed ID, open in a new tab. Private files require the provider's own sharing permissions or sign-in. Every embedded link also has a new-tab action. The server does not fetch author-supplied URLs, except for the guarded link preview of a longread (PR 556).

Authors can send multipart `file` data to `POST /api/v1/assessment-images` or list organization images with `GET /api/v1/assessment-images` using the returned `nextCursor` for the next page. Upload requires a validated JPEG, PNG, GIF or WebP up to 8 MiB. `GET /api/v1/assessment-images/:id` issues a short-lived read URL for a known image ID in the authenticated user's organization; any role that may read tests (`assessmentsRead`: administrator, manager, instructor, learner) may call it, so an employee opens the pictures of a test (until PR 632 the route answered 403 "Missing role policy" to everyone). Image IDs belong to the organization's reusable library. `GET /api/v1/assessment-images/:id/content` returns the image bytes for authors (`assessment.author`, organization-scoped, `private, no-store`) so the browser image editor can draw it on a canvas; the editor saves the result as a new image through the same upload route, and a `kind: file` material may carry `originalId`, the image it was edited from, so the author can restore it.

Local audio and video uploads remain disabled. Enabling them requires reviewing the API and nginx limits (currently 8 MiB and 9 MB), object storage and streaming delivery, MIME and signature checks, `media-src`, storage capacity and the file renderer.

### Assessment presentation (PR 538)

`POST /assessments` and the editor's `content.settings` accept an optional `presentation` object with `titleScreen`, `finalScreen` (`results`, `message`, or `none`), `completionMessage`, and `theme`. Explicitly disabling the title screen requires a null or omitted time limit. The final mode controls the screen after submission. The attempt and its score still feed progress and reports. When an older editor response carries `presentation: null`, saving it treats that value as omitted.

`PATCH /assessments/default-theme` lets an administrator save the default theme for new tests in their organization. The theme accepts an optional six-digit hexadecimal `accent` and optional `headingFont` and `bodyFont` values from `system`, `arial`, `georgia`, and `verdana`, and an optional `buttonShape` (`rounded`, `square`, or `pill`).
