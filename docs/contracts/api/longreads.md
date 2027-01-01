# Longreads

> **Статус:** `CURRENT` human semantics / invariants of one area of the API. The index with every section title is [`../API_CONTRACTS.md`](../API_CONTRACTS.md); the API surface authority is the runtime OpenAPI plus controllers, as stated there.

Lesson type and entity, publishing and versions, blocks, reader, collaboration, progress, files, exchange, AI layer, templates, offline chapters.

## Longread lessons: model, draft API and organization flag (PR 381)

A longread is a `Lesson` with `type = 'longread'` whose content lives in three tables:
`LongreadDocument` (one per lesson: `draftRevision`, `schemaVersion`, reader `settings`), `LongreadChapter`
(`order`, `title`, stable `anchor`, `hidden`) and `LongreadBlock` (`order`, `type`, `schemaVersion`, JSON `content`).
Lesson rows stay light; nothing is stored in `lessons` itself.

**Flag.** `Organization.longreadEnabled` (default `false`) is read and changed through
`GET/PATCH /organizations/:id/features` (`{ "longreadEnabled": boolean }`; read: every role of the organization,
write: admin only, audit `organization.features_updated` when the value changes). While the flag is off,
creating a lesson with `type: "longread"` and every `/lessons/:id/longread*` call answer 404, `GET /lessons/:id`
for a longread answers 404, and longread lessons are left out of lesson lists; all other lesson types behave as before.
Existing longread data is kept when the flag is switched off.

**Custom roles switch (PR 480).** The same endpoints carry `Organization.customRolesEnabled` (default `false`):
`GET` returns `{ "longreadEnabled": boolean, "customRolesEnabled": boolean }`; `PATCH` accepts `customRolesEnabled`
as an optional boolean beside `longreadEnabled` (admin only, audit `organization.features_updated` with a summary
for each value that changed). While the switch is off the effective rights of every user are the built-in role
policies only; stored custom roles and assignments change nothing.

**Custom roles API (PR 484).** Administrator of the organization only (others `403`); every role, user and grant is
looked up inside the caller's organization, so another organization's ids answer `404`.
- `GET /custom-roles[?state=active|archived]` lists roles with `permissions`, `version`, `state` and `userCount`;
  `GET /custom-roles/{id}` returns one.
- `POST /custom-roles` `{ name, description?, permissions?: [{ action, scope }], basedOnRoleId? }` creates a role;
  `basedOnRoleId` ("create based on") copies the description and grants of a role of the same organization, explicit
  `permissions` win. Duplicate name in the organization: `409`.
- `PATCH /custom-roles/{id}` `{ version, name?, description?, permissions? }` changes the role in one step; `permissions`
  replaces the whole set. A stale `version` (or an archived role) answers `409`.
- `POST /custom-roles/{id}/archive` `{ version }` archives the role: its assignments stop working from the next request,
  the history stays. An archived role cannot be assigned (`422`).
- `GET /custom-roles/{id}/assignments`, `PUT /custom-roles/{id}/assignments/{userId}` (assign, idempotent),
  `DELETE /custom-roles/{id}/assignments/{userId}` (`204`, `404` when not assigned). The user must be a member of the
  organization.
- `GET /custom-roles/users/{userId}/permissions` (administrator) and `GET /me/permissions` (any signed-in user, for
  display only) return `{ customRolesEnabled, customRoles: [{ id, name }], permissions: [{ action, builtIn, scopes }] }`.
  The decision is always made again on the server.
A grant set is checked on every save with the shared catalog: unknown action, action that is not delegable, scope the
action does not allow and a missing dependency answer `422` with `problems`. Audit actions: `custom_role.created`
(with `basedOn`), `custom_role.updated` (`added` and `removed` grants, `renamedFrom`), `custom_role.archived`,
`custom_role.assigned`, `custom_role.revoked` (user as target, `roleId`), each with the acting administrator.

**Lessons.** `POST /courses/:courseId/lessons` with `type: "longread"` creates the lesson, its document and one empty
chapter in one transaction. The type cannot be changed to or from `longread` (`PATCH /lessons/:id` answers 400).

**Draft API** (roles and course scope are those of lesson editing: `lessonsCreate`, `@CourseScope('param','id','lesson')`;
a learner gets 403, a foreign organization or foreign course 404):

| Call | Purpose |
|---|---|
| `GET /lessons/:id/longread` | Whole draft: `revision`, `schemaVersion`, `settings`, chapters with blocks (`known: false` marks a block type this server does not know). |
| `PUT /lessons/:id/longread` | Atomic save of the whole draft (autosave): `{ revision, settings?, chapters: [{ id?, title, hidden, blocks: [{ id?, type, schemaVersion, content, settings? }] }] }`. Chapters and blocks without `id` are created, omitted ones are deleted, order is the array order. Returns the saved draft with `revision + 1`. |
| `POST /lessons/:id/longread/chapters/:chapterId/duplicate` | `{ revision }`; deep copy of the chapter right after the original, with new block ids, new ids inside the content and a new anchor. Returns the draft. |

**Optimistic revision.** `revision` must equal the stored `draftRevision`. The check is a single atomic
`UPDATE ... WHERE draft_revision = :revision`, so of two concurrent saves of the same revision exactly one wins; the other
answers `409` with `{ message, currentRevision }` and changes nothing. A `chapter.id` or `block.id` that does not belong to
this longread is `400`.

**Blocks.** The server registry validates known types (`paragraph`, `heading` 1-3, `list` up to 3 levels without level jumps,
`quote`, `note`, `divider`, `code`) with strict zod schemas: unknown keys are rejected, a link must be `http(s)://`, `mailto:`
or an in-document `#anchor` (no `javascript:`/`data:`), a block is at most 100 KB, a chapter at most 1000 blocks, a document at
most 200 chapters and 5000 blocks. A block of an unknown type is stored and returned unchanged (only "JSON object up to 100 KB"
is checked), so an older server never destroys content written by a newer one. Composite types and image/attachment schemas are specified in the PR 384/386 sections below;
audio/video and question types remain PR 387-389.

**Block appearance (PR 586).** An optional strict block-level `settings` object is accepted and returned by draft endpoints for course and standalone longreads. It follows the block through duplication, preview, publication, restoration and exchange. With the field absent, existing clients retain the stored value on update and existing blocks have their previous appearance. Send `{}` to clear the settings. Allowed fields are `background` (`surface`, `muted`, `accent`), `backgroundOpacity` (integer from 0 to 100), `paddingTop` and `paddingBottom` (`small`, `medium`, `large`), `border`, `rounded`, `shadow` (booleans), `align` (`start`, `center`, `end`), `width` (`narrow`, `normal`, `full`) and, from PR 588, the animation fields `effect` (`none`, `fade`, `up`, `left`, `right`), `speed` (`slow`, `normal`, `fast`) and `delay` (integer 0 to 5, tenths of a second).

**Image descriptions (PR 586).** Image blocks and covers accept an optional `decorative` boolean. The reader renders a decorative image with empty alternative text. Both publish endpoints and their pre-checks return a `warnings` array. A visible image with a file, blank `alt` and no decorative flag yields `{ code: "missing_image_description", chapter?, chapterIndex?, blockIndex? }`. Indices are zero-based draft positions. A chapter cover omits `blockIndex`, and the document cover omits both indices. Warnings do not affect `ok` on pre-check or prevent publication.

**Audit.** `longread.updated` (target: the lesson) is written at most once per lesson per 5 minutes per API process, because
autosave is frequent; `organization.features_updated` for the flag.

### Longread chapter/text editor (PR 383)

The existing draft API additionally returns block `title` (nullable author label, at most 200 characters) and `hidden`
(boolean, default false). Both are optional on `PUT`: omission preserves an existing block's metadata; new blocks default
to no label and visible. Chapter duplication copies both fields. PR 382 snapshots and restore also retain them;
restoring a legacy snapshot without those fields defaults to unnamed/visible blocks, leaving the historical snapshot untouched.
A document whose visible chapters contain only hidden blocks is not publishable. Retained blocks are moved before deleted chapters are
removed, so moving a block out of a chapter and deleting its source in one save does not cascade-delete it.

Authors open the lazily loaded TipTap editor from lessons or course forms at `/admin/lessons/:id/longread` or
`/instructor/lessons/:id/longread`. Existing course editing scope and the organization flag apply; no new menu or role.
In the admin UI, `/admin/lessons` retains its localized Activity label (RU: «Задание»). Administrators can change the
same organization-wide longread flag on that page, the Courses list, or inside a course. The setting reports loading,
save failures and retry; it is not offered to non-admins. Course titles link to the course builder; once the flag is
enabled, «Добавить лонгрид» opens the existing lesson dialog with the longread type selected, then navigates to its
draft editor. Existing longread lessons retain their editor link. Changing the setting refreshes the course's lesson
list without discarding unsaved course fields. Localized or short lesson titles receive an ASCII fallback identifier
when they cannot form a valid readable slug; the user-facing title is preserved.
Chapter and block creation, labels, ordering (buttons or Alt+Up/Down), visibility, duplication, confirmed deletion and
undo/redo are local draft operations until the atomic save. At least one named chapter is kept. Copying creates new
server identifiers; renaming/reordering retained chapters keeps their anchors. Restoring deleted content with undo
creates new identifiers if deletion has already been saved.

The editor uses the seven existing block schemas: formatted text, H1–H3, quote/attribution, note/style, divider, code/language
and lists up to three levels. Rich clipboard input is converted to plain text, with active HTML elements removed; URLs
use the same allowlist as the server. Only typed text runs are serialized, never editor HTML. Code and literal markup
are inert text. Unsupported block types/versions are retained as opaque data and are not rendered as HTML or edited.
Reader and preview semantics follow the PR 385 contract below; publication/version semantics follow PR 382.

**Preview with the conditions checked (PR 640).** `GET …/preview` accepts `check=true`: the preview then acts as a reader and also returns `completion`, a reader's `navigation` and `previewState`. The state the preview window keeps (`entered`, `passed` «Continue» ids, `completed` chapter anchors, `answers` by exercise block) is sent back as `state` (base64url JSON, up to 20 000 characters) with every request; one step may be added with `action=continue&blockId=…` or `action=complete&chapter=…` and is accepted only when the same rules as for a reader allow it. `chapter` (an anchor) picks the chapter to show. The server computes everything from the draft and that state and stores nothing; without `check` the response is unchanged.

Autosave is debounced by 900 ms and serial: a request uses its sent revision and identifiers, while typing in flight is
kept for the next request. A 409 stops saving without replacing local content; the author can explicitly reload or copy
their structured draft from a recovery dialog (manual selection also works without clipboard permission). Network errors
require an explicit retry, since the server may already have committed the request. Saved/changed/saving/error/conflict
states are announced; invalid chapter names/size prevent autosave. Unsaved edits are held in browser memory only; closing the tab or following a link
warns the author. Closing despite the warning discards unsaved edits. The editor does not write progress or publish lessons.

## Longread publishing and immutable versions (PR 382)

Every publish cuts a `LongreadRevision`: a never-updated copy of the settings, chapters (title, anchor, hidden) and blocks
(type, schemaVersion, content, optional title/hidden metadata) of the draft, with a number that only grows (`LongreadDocument.lastRevisionNumber` is
incremented under a row lock, so two publishes never share a number), the author and the time. Learners read only versions;
editing or restoring the draft never changes one. Everything is behind the `longreadEnabled` flag (404 when off).

| Call | Roles | Purpose |
|---|---|---|
| `GET /lessons/:id/longread/publish-check` | `lessonsCreate` | `{ ok, reasons, warnings }`; the same check publish runs. |
| `POST /lessons/:id/longread/publish` `{ revision }` | `lessonsCreate` | Publish or republish. `revision` is the draft revision the author saw: a different current one is `409 { currentRevision }`. Result `{ version, publishedAt, warnings }`. |
| `POST /lessons/:id/longread/unpublish` | `lessonsCreate` | New openings stop (404); versions, pinned versions and learners' progress stay. |
| `GET /lessons/:id/longread/versions` | `lessonsCreate` | `{ draftRevision, versions: [{ number, createdAt, author, published }] }`, newest first. |
| `POST /lessons/:id/longread/versions/:number/restore` `{ revision }` | `lessonsCreate` | Replaces the draft with a copy of that version (new block and chapter ids, same anchors, settings restored; `draftRevision + 1`, stale revision is 409). The version itself and all others are untouched. Returns the draft. |
| `GET /lessons/:id/longread/published` | `lessonsRead` (all roles) | The only longread read for learners, see below. |

**Refusal reasons.** Publish answers `422 { message, reasons: [{ code, message, chapter?, blockIndex? }] }` and creates nothing
when the draft has: no visible chapter with content (`empty_document`), a block type this server does not know
(`unknown_block`), a block that fails its schema (`invalid_block`), an internal `#anchor` link to a missing chapter
(`broken_link`), or more required chapters than visible ones (`required_chapters_exceed_visible`). Media and question blocks
(PR 386) add `file_unavailable`; audio/video and question types (PR 387-389) extend the same refusal list.

**Publish rules.** The first publish after changes creates the next number and makes it current, sets the lesson `published`;
publishing again after more changes is a republish (a new number). If the draft has not changed since the latest version,
publishing a published longread is `409` and publishing an unpublished one just switches that version on again (no duplicate).
Two concurrent publishes are serialised by the row lock: one wins, the other gets 409 (same draft revision) or the next number.
A longread lesson becomes `published` only through this action: `POST .../lessons` with `status: "published"` and
`PATCH /lessons/:id/status` to `published` before the first publish are `400`.

**Learner read and pinning.** `GET /lessons/:id/longread/published` returns `{ lessonId, version, publishedAt, schemaVersion,
settings, chapters: [{ title, anchor, blocks }], navigation, preview: false }` without hidden chapters or blocks (reader projection added in PR 385). The first open creates the learner's `Progress`
row (`in_progress`) with `longreadRevisionId` set to the current version; later opens return that pinned version even after
newer ones are published, while new learners get the latest. Answers are never carried over between versions. The draft is
never returned by this call; an unpublished or non-`published` lesson, a missing longread, another organization and the
flag being off are the same `404`.

**Audit.** `longread.published` (`version`, `republished`), `longread.unpublished`, `longread.version_restored`.

## Longread composite blocks (PR 384)

Four known block types join the registry; they are validated on every save (`PUT /lessons/:id/longread`) and again before publishing.

| Type | Content |
|---|---|
| `table` | `{ columns (1-12), widths? (one 1-100 weight per column), headerRow, rows: [{ cells: [{ runs, colSpan, rowSpan, covered }] }] }`, 1-50 rows. |
| `columns` | `{ count: 2 \| 3, columns: [{ id, blocks }] }`; `count` must equal the number of columns. |
| `tabs` / `accordion` | `{ items: [{ id, title (1-100), open?, blocks }] }`, 1-12 items. The two share one shape, so converting tabs to an accordion and back changes only the block `type`; order, titles, ids and nested blocks are kept (`open` exists only for the accordion). |

**Table merge rules.** Every row has exactly `columns` cells. A merged cell is its top-left origin cell with `colSpan`/`rowSpan`; every other cell it covers is `covered: true`, has no text and span 1. The server rejects a span outside the grid, overlapping merges, a covered cell with text (merging must not drop text; the editor moves the covered text into the origin cell) and a covered cell that no merge owns. Table cells hold text runs, edited as plain text in the current editor.

**Nesting.** Tab items, accordion items and columns hold nested blocks `{ id, type, schemaVersion, title?, hidden?, content }`. Nested types are the seven text types, `table`, and the containers themselves, up to 3 container levels (`400` beyond that), at most 50 blocks per slot and 200 per composite block. An unknown type cannot be nested (unlike at the top level, where it is kept as is).

**No cycles, no shared ids.** Every `id` in a composite block (nested blocks, tab/accordion items, columns) is unique, and a block whose own id appears inside its content is rejected (`a block cannot contain itself`). The whole draft is checked as one set: the same id in two blocks is `400 Duplicate block id`. Chapter and block copy (`duplicate`) give every nested id a new value consistently.

Deleting a tab, section or nested block leaves no dangling reference because composites reference nothing outside their own content; internal links still point only at chapter anchors.

## Longread as an entity: routes by longread id (PR 547)

A longread is an entity of its own (PR 546); PR 547 adds routes by its id. They need the longread feature flag
(otherwise `404`) and the `lessonsCreate` roles (administrator, instructor); learner reads need `lessonsRead`.
The lesson routes `/lessons/:id/longread…` stay as the transitional layer and reach the same document.

- `POST /longreads { title }` creates a longread without a course: one document, one empty chapter, `createdBy` the caller.
- `GET /longreads/:id` returns `{ id, title, createdBy, draftRevision, published, placements: [{ id, courseId, courseTitle, lessonId, order, required, status }], otherCourses }`:
  where the longread is used. An instructor sees only the courses they teach; the number of the others is `otherCourses`.
- `PATCH /longreads/:id { title }` renames it.
- `POST /longreads/:id/placements { courseId, required?, readAgain? }` uses the longread in a course by adding a lesson of type
  `longread` that shows the same document (`409` if it is already used there; the lesson is published when the longread is).
  `DELETE /longreads/:id/placements/:placementId` takes it out: the lesson and placement are soft-deleted, the longread, its
  other courses and every learner's progress and results stay.
- `GET|PUT /longreads/:id/draft`, `POST /longreads/:id/chapters/:chapterId/duplicate`, `GET /longreads/:id/publish-check`,
  `POST /longreads/:id/publish`, `POST /longreads/:id/unpublish`, `GET /longreads/:id/versions`,
  `POST /longreads/:id/versions/:number/restore`, `GET /longreads/:id/preview`, `POST /longreads/:id/embed/resolve` behave
  like the lesson routes with the same bodies and revision checks. The draft answers `{ lessonId, longreadId, … }`
  where `lessonId` is the first course lesson (files and exercises still hang on a lesson until PR 549) or `null`.
  Publishing and unpublishing set the status of every course lesson that shows the longread. Exercise blocks need a course:
  publishing a longread without one is refused as `question_unavailable`.
- `GET /longreads/:id/published?courseId=&chapter=`, `PUT /longreads/:id/position?courseId=` and
  `POST /longreads/:id/completion?courseId=` are the learner calls through the course the longread is used in
  (`404` if it is not used there); entitlement and progress are those of the course lesson. Since PR 548 `courseId` may be left out: see the next section.
- Who may edit: the organization administrator, the creator, and instructors of a course the longread is used in. Anyone else,
  and any other organization, gets `404`.
- Audit: `longread.created`, `longread.attached`, `longread.detached` (target type `longread`); draft, publish and restore
  calls by id are recorded with target type `longread`.

## Longread collaboration (PR 600)

The author routes below require `longread.edit` and access to the longread in the current organization.

| Method and path | Request and response |
| --- | --- |
| `POST /api/v1/longreads/{id}/editor-presence` | Send `{ sessionId, target }` with a tab UUID and a chapter or block target `{ kind, id }`. Use `target: null` to release the tab's lease. Returns the current draft revision and other authors' active leases with an expiry in Unix milliseconds. |
| `GET /api/v1/longreads/{id}/collaborators` | Optional `search` filters eligible invitation candidates by name. Returns `canInvite`, up to 30 candidates, and the 50 most recent recorded draft changes with author and time. |
| `POST /api/v1/longreads/{id}/collaborators` | The creator or an administrator submits `{ userId }` for an active employee with `longread.edit` in the same organization. Repeating an invitation leaves a single grant. |

A lease lasts two minutes, can be renewed by its tab, and applies to a chapter's fields and order or to the entire
targeted block. Draft saves keep the atomic revision check. A stale revision or a write affecting another author's
active lease returns HTTP 409. The editor polls every five seconds and merges independent block edits after reading
the latest draft.

## Longread progress by place (PR 548)

Progress is kept per place: a course (the course lesson's `progress` row, as before) or the longread read on its own
(`longread_readings`, one row per person and longread). Reading in one place never completes the other.

- `GET /longreads/:id/published`, `PUT /longreads/:id/position` and `POST /longreads/:id/completion` read the standalone place
  when `courseId` is left out. The answer has `lessonId: null`. Until assignments reach longreads (PR 552) a learner-only
  user gets `404` there (no way to be given the longread outside a course); administrators, managers and instructors can
  read it. An unpublished or deleted longread is `404`.
- What a person read on their own **before** the longread came into a course carries into that course the first time they
  open it there (position, finished chapters and the version they started on; the course counts it when it recomputes
  completion). Reading on one's own after the longread is in the course is not counted. `POST /longreads/:id/placements`
  accepts `readAgain: true` to switch the carry-over off for that course; `GET /longreads/:id` returns `readAgain` per place.
- `POST /longreads/:id/progress/reset { courseId?, userIds?, groupIds?, departmentIds?, includeDescendants? }` makes people
  read again in one place (`courseId` null or left out = standalone). Needs at least one target. Roles are those of
  `usersUpdate` (administrator, manager); a manager reaches only people of their own team, the others are counted as
  `skipped`. Answers `{ reset, skipped }`; `skipped` also counts people who have no progress in that place. For each person the
  replaced result (`status`, `score`, `completedAt`, `version`) is written to `longread_progress_resets`, the live row starts
  from the beginning on the latest published version, and a `longread_reset` notification is created (link to the lesson
  for a course place, none for standalone). Audit: `longread.progress_reset`.
- Exercises are counted by place too since PR 549: see the next section.

## Longread files and exercises without a course (PR 549)

Files, images, audio, video and exercises hang on the longread itself, not on a course lesson.

- `DELETE /longreads/:id/files/:fileId` and `DELETE /lessons/:id/longread/files/:fileId` remove an uploaded file of the longread (authors only; 409 when a saved version uses it).
- `POST /longreads/:id/files`, `GET …/files/:fileId`, `PUT …/files/:fileId/content`, `POST …/files/:fileId/multipart/{initiate,complete,abort}`,
  `GET …/files/:fileId/{preview,download}?version&courseId` mirror `lessons/:id/longread/files…` (same author roles as the longread editor,
  same virus scan and cleanup). A file of a longread with no anchor lesson is stored with `courseId` and `lessonId` null.
- `GET|POST /longreads/:id/questions` (question bank of the draft), `POST /longreads/:id/exercises/:blockId/preview`,
  `GET /longreads/:id/exercises?version&courseId`, `POST /longreads/:id/exercises/:blockId/attempts?courseId` and
  `POST /longreads/:id/exercises/finish?courseId` mirror the lesson routes. `courseId` left out = the standalone place.
- Attempts are counted per place: the unique keys of `assessment_attempts` for exercises include `course_id` (a partial index covers
  the null course), so a person can answer the same block in the standalone longread and in each course without mixing results.
- `Assessment` and `AssessmentPlacement` carry `longreadId`; `POST /assessments/:id/placements` accepts `{ longreadId, blockId }` with no
  `courseId`/`lessonId`. The result of a longread exercise has `longread: { lessonId: string | null, longreadId, version }`.

## Picture library and picture bytes (stage 28.11)

- `GET /longreads/:id/files?kind=image&scope=library` (and `GET /lessons/:id/longread/files?kind=image&scope=library`) lists checked pictures
  of the organization's other longreads, newest first, at most 60: `[{ id, longreadId, longreadTitle, fileName, mimeType, sizeBytes }]`.
  An instructor sees only the pictures of longreads they may edit. Without `scope` the list is unchanged.
- `GET /longreads/:id/files/:fileId/content` (and the `lessons/:id/longread` form) returns the bytes of a checked picture to an author of
  that longread, `Cache-Control: private, no-store`. The editor uses it to copy a picture from the library and to crop or rotate one; the
  result is uploaded as a new file through the usual upload and virus scan, and the original stays.

## Longread list and folders (PR 550)

- `GET /longreads` lists longreads: `[{ id, title, folderId, createdBy, createdAt, updatedAt, published, courses: [{ id, title }] }]`
  sorted by title, at most 1000. The administrator sees every longread of the organization; an instructor sees the ones they
  created or that are used in a course they teach (same rule as the editor). Deleted longreads are not listed.
- Folders are the shared `/library-folders` tree with `scope: 'longread'`; `Longread.folderId` is optional (null = the root, so
  every existing longread stays in the root). Moving a longread is `POST /library-folders/bulk { scope: 'longread', kind: 'item', action: 'move', ids, parentId }`.
  Deleting a folder moves its longreads to the root; a longread is never deleted from the folder list. Only administrators
  manage the folders (403 otherwise); the list itself is open to everyone who may edit longreads.

## Longread list, creation outside a course (PR 551)

- `GET /longreads?search&status=published|draft&courseId|excludeCourseId&folderId|root&sort=title|updatedAt|createdAt&order&page&perPage`
  now answers `{ items, total, page, perPage, counts: { all, published, draft } }`; counts ignore the status filter.
  Visibility rules are unchanged (administrator: all; instructor: own and from taught courses).
- `POST /longreads { title, folderId? }` creates a standalone longread, optionally in a `longread` folder (404 for a foreign or
  wrong-scope folder). Instructors get 403; attaching to a course stays `POST /longreads/:id/placements`.

## Longread assignment, link and my materials (PR 552)

The standalone place (a longread read on its own, without a course) is no longer closed to learners. Same model as the
standalone test: `longread_assignments(longread_id, user_id, due_at, reminded_at)` and a link token on the longread.

- `GET /longreads/standalone/mine` (any reader): `[{ longreadId, title, dueAt, source, status: 'not_started'|'in_progress'|'completed' }]`
  for published longreads given to the person, nearest due date first.
- `GET /longreads/standalone/assignable` (administrator, manager): `[{ id, title }]`, the published longreads that can be given out.
- `POST /longreads/:id/assignments { target: 'user'|'group'|'department', targetId, dueAt }` → `{ assigned, changed }`. Allowed to the
  administrator, the author (or an instructor of a course that uses the longread) and a manager; a manager reaches only people of
  their own team (404 for anyone else). A longread that is not published is 404. Giving it again with the same due date changes
  nothing; a new due date resets the reminder. Each changed assignment creates a `longread_assigned` notification.
- `GET /longreads/:id/assignments` → `{ linkEnabled, items: [{ userId, name, dueAt, status }] }`, a manager sees only their team.
- `POST /longreads/:id/link` → `{ token }` creates or replaces the link, `DELETE /longreads/:id/link` → `{ token: null }` revokes it;
  administrator and author only (403 for a manager). Both delete the access of everyone who opened the previous link. Only the SHA-256 of
  the token is stored. The link is `/learn/longreads/:id?token=<token>`.
- `POST /longreads/:id/link/open { token }` → `{ allowed, title }`: a signed-in person opens the current link and may then read the
  longread; a wrong, renewed or revoked token and an unpublished longread are 404.
- `GET /longreads/:id/standalone/access` → `{ allowed, title }` or 404 for a learner without an assignment or an opened link.
- Reading a longread on its own (`GET /longreads/:id/published` and the position, completion, exercise and file calls without
  `courseId`) needs, for a learner, an assignment or an opened link; 404 otherwise. Staff roles read as before.
- A background job sends one `longread_due_soon` notification a day before the due date to people who have not finished.
  Resetting reading (PR 548) now links its notification to `/learn/longreads/:id` for the standalone place.

## Longread assignment rules and catalog (PR 595)

- `GET /longreads/:id/access-settings` returns rules, selectable departments and groups, and catalog settings for administrators.
- `POST /longreads/:id/assignment-rules` accepts `{ target, targetId, dueDays }` and returns `{ id }`. The target is a department
  or group UUID, or a built-in role. A deadline of 1–3650 days is calculated from the time the rule assigns the longread.
- `PATCH /longreads/:id/assignment-rules/:ruleId` accepts `{ enabled }`. The background worker checks current memberships for
  enabled rules every minute. It creates one assignment and one `longread_assigned` notification for each matching recipient
  without an assignment or completed standalone reading.
- `GET /longreads/:id/assignment-rules/:ruleId/history?page=1` returns `{ items: [{ userId, name, assignedAt }], hasNext }`.
  Pages contain up to 50 assignments created by the rule.
- `PUT /longreads/:id/catalog` accepts `{ catalogListed, catalogDescription, catalogCoverUrl, catalogDueDays }`. The description
  and HTTPS cover URL can be null. Showing a longread in the catalog requires a published revision.
- `GET /longreads/standalone/catalog` returns published, listed longreads available to the signed-in reader, with their description,
  cover and deadline in days. The list omits existing assignments. `POST /longreads/:id/catalog/enroll` rechecks folder access
  and returns `{ enrolled: true }` on success. Repeating enrollment leaves the existing assignment and its deadline intact.
- `GET /longreads/standalone/mine` reports the origin of each assignment in `source` with `manual`, `rule` or `catalog`.

## Longread analytics (PR 553)

- `GET /longreads/:id/analytics?place=all|standalone|<courseId>&page=1&perPage=25` (`private, no-store`; roles as for assignments:
  administrator, author or instructor of a course that uses the longread, manager for their own team). Answer:
  `{ longread, place, places[{ key, kind, title, readers, completed, inProgress, notStarted, completionPercent, averageProgress, medianSecondsToFinish }], summary, chapters[{ anchor, title, entered, completed, medianSeconds }], exercises[{ assessmentId, title, attempts, people, passed, averagePercent }], readers{ total, page, perPage, items[{ userId, name, department, place, status, percent, chapter, startedAt, updatedAt, completedAt }] } }`.
  `summary` of `all` is the sum of `places`; course and standalone numbers are never mixed. People assigned but not yet reading count as `not_started`.
  An unknown place or a longread the caller may not manage is 404. Reading time is the time from entering a chapter to finishing it.
- PR 641: `GET /longreads/:id/analytics` also accepts `search` (part of the reader's name, up to 100 characters) and `status` (`not_started|in_progress|completed`);
  they narrow only `readers` (its `total` follows), never `summary`, `places` or the tables. `longread.version` is the published version number or `null`.
- `GET /longreads/:id/analytics/export?place=…&locale=ru|en|kk|zh` → XLSX `longread-analytics.xlsx` (sheets: summary, chapters, exercises, readers; at most 5000 reader rows).

## Longread visual blocks and link preview (PR 556)

Six more known schema-version-1 block types, all strict data (no HTML, unknown keys rejected). They are top-level
blocks only; they cannot be nested in columns, tabs or an accordion. Rich-text fields are cleaned like image captions.

- `markedimage`: `{ fileId: uuid|null, alt, caption, markers: [{ id, x, y, label, text, color, icon }] }`; at most 30
  markers with unique ids; `x`/`y` are percentages 0–100 of the picture; `color` is `#RRGGBB`; `icon` is one of
  `info|warning|check|star|question`.
- `imagetext`: `{ fileId: uuid|null, alt, title, body, items: string[≤10], position: top|center|bottom, textColor:
  light|dark, shade: 0–80, height: small|medium|large }`.
- `timeline`: `{ orientation: vertical|horizontal, events: [{ id, label, title, text }] }`; 1–30 unique events.
- `flashcards`: `{ perRow: 1–5, cards: [{ id, front, back }] }`; 1–20 unique cards.
- `linkpreview`: `{ url: https-url|null, title, description, siteName, imageUrl: https-url|null }`. Addresses use the
  same rules as direct video URLs (HTTPS, no credentials or port, public-form host name). The reader only shows these
  stored values; it opens the page in a new tab (`rel="noopener noreferrer nofollow"`) and loads the picture with no referrer.
- `dialogue`: `{ stepByStep: boolean, characters: [{ id, name, color }] (1–6), lines: [{ id, characterId, text }] (1–60) }`;
  every line must belong to a character of the same dialogue.

## Charts, diagrams, cards, 360° photo and illustrations (stage 28.11)

Five more visual block types (top level only, schema version 1, strict):

- `chart`: `{ kind: bar|pie|line, title ≤ 150, unit ≤ 20, items: [{ id, label 1–60, value 0–1 000 000 000 }] }`; 1–12 items; a line needs
  two points; a circle takes up to eight parts and needs a number above zero.
- `diagram`: `{ kind: process|cycle|pyramid, items: [{ id, title 1–80, text ≤ 300 }] }`; 2–8 items.
- `iconcards`: `{ perRow: 2–4, items: [{ id, icon, title 1–100, text ≤ 400 }] }`; 1–12 cards; `icon` is one of the built-in names.
- `panorama`: `{ scenes: [{ id, title 1–80, fileId: uuid|null, alt, points: [{ id, yaw -180…180, pitch -85…85, label 1–60, text ≤ 600,
  target: scene id|null }] }], caption }`; 1–8 scenes with at most 12 points each; a point leads only to a scene of the same block.
- `artwork`: `{ art, alt ≤ 2000, caption, width: 20–100, align: start|center|end }`; `art` is one of the platform's own illustrations,
  so the block holds no file. An empty `alt` marks the picture as decoration.

Text blocks gained optional looks: `list` `marker: check|arrow|star` (unordered lists), `divider` `style: dots|wave|slant`, `quote`
`photo: { fileId } | null` (a picture of the same longread; a template keeps the words and drops the photo).

## Longread showing blocks (PR 594)

Four more visual block types (top level only, schema version 1, strict, validated by `visualBlockSchemas` like the other visual blocks):

- `gallery`: `{ layout: grid|carousel, perRow: 2–4, items: [{ id, fileId: uuid|null, alt, decorative, caption ≤ 300 }] }`; 1–24 pictures with unique ids.
- `beforeafter`: `{ before: { fileId, alt, label ≤ 40 }, after: { … }, caption, start: 0–100 }`.
- `counters`: `{ items: [{ id, kind: number|ring, value, max > 0, decimals: 0–2, prefix ≤ 10, suffix ≤ 10, label 1–100 }] }`; 1–8 unique items; the value of a ring lies between 0 and `max`; numbers are finite and within ±1 000 000 000.
- `stepsimage`: `{ side: start|end, steps: [{ id, title 1–150, text (rich, ≤ 1000), fileId|null, alt, decorative }] }`; 1–12 unique steps; a step without a picture keeps the picture of the step before it.

Every picture of these blocks is a file of the same longread and a picture type (`file_unavailable` / 400 for a wrong reference). A null file of a gallery or
of «before and after» is a draft placeholder and blocks publication, a step without a picture does not. A picture without `alt` (and without `decorative`, which
«before and after» does not have) gives `missing_image_description` at publication, once per block. In a knowledge-base article the blocks are `described`
(pictures with captions, the numbers as a list, the steps as headings with text and pictures); in the package they are `script` (`ARTICLE_RULES`, `PACKAGE_BLOCK_SUPPORT`).
The reader draws them from this data only: nothing is HTML, and with «reduce motion», saved data or paused animations the counters show the final values at once.

## Longread animation block (PR 590)

A seventh visual block type, `animation` (top level only, schema version 1, strict):
`{ kind: image|lottie|video, fileId: uuid|null, alt, decorative: boolean, caption, width: 10–100, align: start|center|end, loop: once|loop }`.
`image` references a picture file (GIF, animated WebP, APNG as `.png`, or SVG), `lottie` a Lottie JSON file, `video` an MP4/WebM file
that the reader plays muted. The file group follows `kind` (picture / Lottie / video), so a file of the wrong type is refused like any
other wrong reference; a null file is a draft placeholder and blocks publication (`file_unavailable`). A picture or animation without
`alt` and without `decorative` gives the `missing_image_description` warning at publication, like `image`. In a knowledge-base article
and in the package the block is `described` / `script` (`ARTICLE_RULES`, `PACKAGE_BLOCK_SUPPORT`).

Uploads (see `STORAGE_UPLOAD_STATUS.md`): `image/svg+xml` (`.svg`, up to 1 MiB) is **refused** when it contains a DOCTYPE or entity, a
processing instruction, `script`, `foreignObject`, embedded documents, event handlers, or any `href`/`src`/CSS `url()` that does not
point inside the file (`#id`) or carry an embedded PNG/JPEG/GIF/WebP; `application/json` (`.json`, up to 1 MiB) must be a Lottie
animation with at most 300 layers (including precompositions), at most 4096×4096 and 120 frames per second, without expressions (a string under
`x`), without outside picture files or fonts, and not nested deeper than 64 levels. Both checks run on the buffered and the multipart
path after the scan.

### Picture movement (PR 591)

The `image` block (and a document or chapter cover) accepts an optional strict `motion` object written by the «Animate» window; it is data
only (no code, no HTML, no file): `{ mode: preset|parts|steps, preset: zoom|panRight|panLeft|kenBurns|sway|pulse|revealLeft|revealBottom|revealCircle|shimmer,
speed: slow|normal|fast, repeat: once|loop, printFrame: start|end, parts: [{ id, shape: rect|ellipse|free, points (percent of the picture; two corners for a rectangle or
oval, 3–24 points for a contour), motion: sway|pulse|rotate|appear|float|glow, delay 0–10 s }] (at most 8), steps: [{ scale 50–300, x/y −50…50, rotate −45…45,
opacity 10–100 }] (at most 5), callouts: [{ id, kind: arrow|frame|highlight|marker|label, x, y, w, h, text ≤100 plain characters, step 1…steps }] (at most 10) }`.
A `parts` movement needs at least one area and a `steps` movement at least one step; ids are unique; a callout names an existing step. The file reference and
all publication checks of the picture are unchanged, and the picture file itself is never modified. In an article and in the package the block stays `image`
(the movement is dropped there). The reader computes the movement on the device.

`markedimage` and `imagetext` pictures are owned image references like `image` (same publication checks, snapshots,
restore and cleanup). A null picture or a `linkpreview` without an address is a draft placeholder and blocks publication
(`file_unavailable`).

`POST /lessons/:id/longread/link-preview` and `POST /longreads/:id/link-preview` accept strict `{ url: string }`
(1–2048 characters) with `lessonsCreate`, lesson course scope or longread authorship, and answer
`{ url, title, description, siteName, imageUrl }` read by the **server**. This is the only place where the server
fetches an author-supplied address, so it is guarded against reaching internal addresses (SSRF): HTTPS only, no
credentials or custom port, the host is resolved by the server and every resolved address must be public (loopback,
private, link-local, shared CGNAT, multicast, reserved and documentation ranges, IPv4-mapped IPv6 included, are refused
— one non-public answer refuses the whole request), the connection is pinned to the checked address (no second DNS
lookup), redirects are followed by hand at most 3 times and each target is checked again, the wait is 5 seconds, only
`text/html` answers are read and at most 512 KiB of them. Only plain text (tags and entities removed, length-limited) and
one HTTPS picture address are returned; no HTML is stored. A refused address answers 400, an unreachable or unreadable
page 502.

## AI layer (PR 560, PR 599)

AI requests use the organization's consent, limits and journal. The server invokes the configured provider. Request schemas live in `@lms/shared/ai`.

- Provider is chosen by the environment variable `AI_PROVIDER`: `off` (default for text)
  or `test` (a predictable answer without a network; refused when `NODE_ENV=production`). Any other value stops the API at start.
  With `AI_PROVIDER=off`, an optional HTTPS adapter configured by `AI_ANIMATION_ENDPOINT` handles image animation.
  `AI_ANIMATION_API_KEY` is an optional Bearer token used only on the server.
- `GET /ai/status` (`lessonsCreate`) answers `{ available, features[] }`. It is `available: false` unless a provider exists, the
  organization switched AI on, agreed to the **current** consent text and allowed at least one function. Editors show an AI
  button only when their function is listed; any error means "show nothing".
- `GET /ai/settings` and `PUT /ai/settings` (administrator only). Body: `{ enabled, features[] (translate, exercise, image,
  image_description, image_animation, ask, summary, structure, analysis, reminder), monthlyLimit (0–100000), dailyUserLimit (0–1000), consent, profile? }` (strict).
  Stage 27.20: `profile` = `{ name (1–40), style (friendly|business|brief), model (fast|balanced|advanced), languages[] (ru|en|kk|zh, at least one),
  instruction (≤2000), sources: { materials, courses }, roles[] (admin|manager|instructor|mentor|learner), noPersonalData }`, stored in
  `organization_ai_settings.profile` (jsonb, null = defaults). The answer also has `profile` and `sources: { materials, courses }`
  (how many library materials and courses the helper may name); the audit row holds the length of the instruction, never the text. `enabled` without
  `consent` is 403; `consent: true` records the date, the administrator and the consent text version once per version; `consent: false`
  withdraws it. Defaults: off, no functions, 200 per month, 20 per day per person. Audited as `ai.settings_changed`
  (target `organization`, metadata holds the choices, never text).
- `GET /ai/usage` (administrator only): this month's used count, limit and count per function, `days` (the last 14 days, `{ date, count }`, counted requests only) and the last 20 journal rows.
- `POST /ai/ask` (`aiAsk`: every signed-in role; the organization decides who in `profile.roles`, administrators always) — stage 27.20, the helper chat.
  Body `{ text (1–2000), history[] (≤6 of { role, text }), language? }`. Answer `{ text }`. Order: no provider 503; AI off, consent not current,
  the function `ask` not allowed, or the role not in `profile.roles` 403 (journal `refused`); limits 429; otherwise counted like `/ai/draft`.
  The provider gets the persona (name, style, model, languages, instruction) and, per allowed source, only the **titles** of up to 30 courses and
  library materials of the caller's organization; never course content, answers or files. With `noPersonalData` the question and history are redacted
  on the server first: e-mail addresses become `[email]`, phone numbers `[phone]`, the asker's name `[name]`. The journal keeps only sizes and the outcome.
- `POST /ai/draft` (`lessonsCreate`) supports text and image animation. A text body `{ feature, text (1–20000), language? (ru|en|kk|zh) }` returns `{ draft: true, text }`.
  For `feature: "image_animation"`, send `{ feature, action, image }` with a supported action and a Base64 JPEG (up to 96,000 characters).
  The image request requires consent version 2. It returns `{ draft: true, webp }` with an animated WebP in Base64 and a duration of at most five seconds.
  Order: no provider 503; AI off, no valid consent or function not allowed 403 (journal row `refused`); monthly (organization) or
  daily (person) limit used up 429 (`refused`, not counted); otherwise the request is counted under a per-organization lock (so
  parallel requests cannot overspend), the provider is called (30 s for text, 60 s for animation), the row becomes `ok`. A provider failure answers 502
  `The AI service did not answer` and stays counted as spent (`error`). Limits use UTC month and day.
- The journal `ai_request_logs` holds feature, provider name, outcome, input and output sizes in characters, duration, user and time;
  never the text, the answer, a picture or a key. The text is not stored anywhere, and a provider failure is logged as its kind only.
- The author reviews the image animation draft before accepting it. Acceptance uploads the WebP through the longread file API. The original block changes after that file passes scanning.

## Look of a longread (PR 557)

Everything is data (a colour, a preset name, a file id); the reader turns it into CSS variables by allowlist. No CSS or HTML is stored.

- The longread settings may carry `theme: { accent: '#RRGGBB' | null, headingFont, bodyFont }` (strict). A font is
  `{ kind: 'preset', preset: 'system' | 'serif' | 'rounded' | 'mono' | 'manrope' | 'inter' | 'montserrat' | 'rubik' | 'nunito' | 'merriweather' | 'lora' | 'literata' }`
  (the named fonts are shipped with the web application, with Cyrillic and Kazakh letters) or
  `{ kind: 'custom', fileId, name (1–80), rightsConfirmed: true }`: the author confirms the right to use the font, and a custom font
  cannot be saved without it. The accent must read on white (WCAG AA, contrast at least 4.5), otherwise 400. On the dark page the
  reader lightens the accent until it reads there too; in the high-contrast mode the mode's own colours win.
- Stage 28.11: the theme may carry `layout: 'classic' | 'magazine' | 'cards' | 'focus'` (left out = `classic`), how chapters and blocks
  are arranged on the page. The editor's ready styles set the layout, fonts and accent together.
- PR 588: the theme may also carry a strict `motion: { enabled, effect, speed, parallax, progressBar, stickyTitle }` (all optional with
  defaults `false`, `fade`, `normal`, `false`, `false`, `false`; `effect` and `speed` as for a block). A longread without `motion` has no
  animations; a block's own `effect` wins over the longread default. The API only stores and returns it; the reader applies it.
- A chapter may carry `background: '#RRGGBB' | null` (column `longread_chapters.background`, a DB check allows only that form).
  It must keep the dark page text readable (contrast at least 4.5), otherwise 400; on the dark page it is only a faint tint.
  Save leaves an omitted `background` unchanged and clears it with `null`; duplicate, publish (snapshot), restore and the learner
  read carry it.
- Custom font files are owned files of the longread like pictures: `font/woff2` (`.woff2`) and `font/woff` (`.woff`), the file
  header (`wOF2`/`wOFF`) and the declared length are checked after the upload, at most **2 MiB**; the same upload, scan and
  immutability rules apply. Fonts are accepted only by the longread file routes (every other upload path still refuses them) and are
  never attachments. A reference to a file that is not a font, or is not in this longread, answers 400; publishing needs the font
  scanned. The reader loads the font through the same short-lived file address as a picture (`font-src` allows `https:`), and the
  text stays in the system font until it arrives or if it cannot be loaded.
- `GET /longreads/default-theme` (`lessonsCreate`) answers `{ theme: LongreadTheme | null }`: the look new standalone longreads
  start with (an invalid stored value is ignored). `PUT /longreads/default-theme` (administrator only) takes a theme, refuses a
  custom font (a font belongs to one longread's files) and a pale accent, and is audited as `longread.default_theme_changed`
  (target `organization`). The value lives in `organizations.longread_default_theme`.
- Block templates (15 ready sets built from ordinary blocks) are created in the editor and need no API.

## Continue button look and grading by a test (PR 555)

- The `continue` block content may carry `label` (text, at most 60 characters, trimmed; empty means the default word) and `color`
  (`primary` default, `secondary`, `danger`; the three button looks of the design system, never a free colour). Both are optional and a
  block without them parses and gates exactly as before; the server still decides what is open (`mode`, `minViewSeconds`), and the part
  after a closed button is not sent and `complete` for it answers 422.
- The longread settings may carry `grading: { mode: 'none' | 'test', assessmentId }`. With `mode: 'test'`, publishing needs that test in a
  visible exercise block, otherwise 422 with reason `grading_test_missing`. Without `grading` (or `none`) nothing changes.
- `GET /longreads/:id/analytics` adds `grading: { assessmentId, title, graded, passed, averagePercent } | null` (of the published
  version, for the chosen place) and `grade: { percent, passed } | null` on each reader: the last final result of that test in the
  place the person reads in. The XLSX gets a grade column for the readers sheet when the longread is graded.

## Package settings of a longread (PR 561)

The longread settings (`PUT .../draft`, `GET .../draft`, the published snapshot, duplicate, restore and the exchange file) may carry
`package: { viewDays: 1–3650 | null (default null), blockPrint: boolean (default false) }` (strict; any other field is 400).
They are the settings a later SCORM/xAPI package will use. Nothing applies them yet: reading, printing and files ignore them, and
there is no export route. A save that omits `package` leaves the stored value unchanged only because the editor sends the settings
whole; the server stores exactly what it receives. The model of the future package is described in
`docs/contracts/LONGREAD_PACKAGE_MODEL.md` and `@lms/shared/longread-package`.

## Longread exchange between organizations (PR 559)

Exchange routes require `lessonsCreate` or the equivalent `longread.edit` permission. Longreads must be enabled for the
organizations involved. Export and code issuance additionally require ownership of an active longread in the caller's organization.

- `GET /longreads/:id/exchange/export` downloads the saved draft as a signed `.longread` file, up to 256 MiB.
- `POST /longreads/:id/exchange/code` returns `{ code, expiresAt }`. The new code replaces the previous code and lasts 24 hours.
- `POST /longreads/exchange/import` accepts a multipart `file` from the same installation.
- `POST /longreads/exchange/redeem` accepts `{ code }` and consumes it in the transaction that saves the copy.

Both import routes return `{ id, title }` for a standalone draft owned by the caller. The draft has its own chapters, blocks,
questions, and stored files. Chapter anchors, settings, theme and localized content are preserved. On author draft routes,
`settings.languageVersions` accepts optional `ru`, `en`, `kk`, and `zh` entries with a `title` and ordered `chapters` with
anchors. Exchange failures provide a reason in `error.details[].code`. The file signature, contents and types are validated on
import. File limits and storage behavior are documented in [STORAGE_UPLOAD_STATUS.md](../STORAGE_UPLOAD_STATUS.md).

## Longread reader marks and deleting a longread (PR 593)

A reader keeps their own bookmarks, colour highlights and notes per place: a course lesson (`/lessons/:id/longread/marks…`) or a
longread read on its own (`/longreads/:id/marks…`). Both pairs of routes need `longread.read` and the same access check as reading.

- `GET …/marks` answers `LongreadMark[]` (`{ blockId, bookmarked, color, note, updatedAt }`) of the signed-in user only (`private, no-store`).
  Nobody else reads them, including a manager or an administrator: every query is scoped by the session user.
- `PUT …/marks/:blockId` takes a strict body with at least one of `bookmarked` (boolean), `color` (`yellow|green|blue|pink|null`) and
  `note` (text up to 1000 characters or `null`; trimmed). It answers `{ mark }`; `mark` is `null` when nothing is left and the row was removed.
  The block id must be a UUID; more than 300 marks in a place is 409. Two quick taps on one block do not make two rows.
- `DELETE …/marks/:blockId` removes the row (repeating it changes nothing).
- Marks are stored in `longread_reader_marks`, apart from the reading progress, so resetting progress (PR 548) does not touch them.
  Search over the text is done in the browser over the chapters the server already sent: text of a closed chapter or behind a closed
  «Continue» is never sent, so it cannot be found.
- `DELETE /longreads/:id` (`longread.edit`, only the administrator or the creator) marks the longread deleted, closes its standalone link and writes the
  audit action `longread.deleted`. A longread that is still in a course answers 409 with code `longread_in_use`: detach it from the courses first.
  Results already collected stay in the database.

## Longread learner reader and author preview (PR 385)

`LearnerLessonDetailPage` opens the published reader for a longread. Before pinning or returning content, the API
checks the organization flag, non-deleted lesson/course and, for learner-only users, a published course and fresh
entitlement through the existing learning-target resolver (direct/group/department/position assignments or enabled
self-enrollment). Revoking access therefore also blocks a previously pinned reader with 404. Existing instructor
course scope and role policies still apply. No new roles or navigation entries are introduced.

- `GET /lessons/:id/longread/published?chapter=<anchor>` restores the saved cursor, or opens a visible, already
  accessible chapter. `navigation` contains `chapter`, nullable `headingIndex`, `allowedAnchors`, `previousAnchor`,
  `nextAnchor`. Chapter anchors survive renaming. Hidden/foreign/unknown chapters answer 404. Sequential mode
  omits the bodies of unvisited chapters; direct GET of an unvisited chapter is 404.
- `PUT /lessons/:id/longread/position` accepts only `{ version, chapter, headingIndex?, mode? }`; mode is `navigate`
  (default) or `bookmark`. The user/organization come from the session. A row lock serializes position updates and
  keeps the visited frontier monotonic. Sequential navigation allows at most the next chapter; the client cannot
  submit its own frontier. A heading index addresses a visible heading in that pinned chapter. A stale version or
  bookmark arriving for a previous chapter is 409; an invalid heading is 400. The response is the same reader view.
- `GET /lessons/:id/longread/preview?chapterId=<uuid>` is author-only (`lessonsCreate` + existing course scope).
  It reads the saved draft, filters hidden chapters/blocks and returns `preview: true`, `version: null`,
  `draftRevision` and navigation through all visible draft chapters. Unknown/hidden/foreign chapter IDs are 404.
  It never calls the published-reader pinning path and creates no progress, attempts or certificates. The editor
  enables preview after saving a visible chapter; width presets are desktop, tablet (768 px) and phone (375 px).

Reader preferences use the existing draft `settings`: `readingOrder` free/sequential, `requiredChapters` (0–200,
validated against visible chapters on publish), `tableOfContents` expanded/collapsed/off, `direction` ltr/rtl,
`allowCopy`. Heading content additionally accepts optional boolean `excludeFromToc`: the heading stays in the text.
H2/H3 form nested contents; collapsed/off contents leave no reserved column. Rendering is read-only React text and
an allowlist of typed blocks/links, never HTML. Unknown/future blocks show a safe placeholder. The reader is lazy
loaded without TipTap. URLs and chapter counts use bidi isolation; code remains LTR. With `allowCopy: false`, copy
buttons are omitted, while text selection, keyboard copying and assistive technology remain available. This is a
UI preference, not content protection.

The existing `Progress` stores `longreadReadingState` (pinned version, chapter anchor, heading index and greatest
visited chapter index). Chapter/heading links and browser history restore reading position. Navigation is **not**
chapter completion: neither status, score nor completion time is changed by position writes, and the reader offers
no generic complete-lesson action. Required chapters are configured/displayed here; assessment/time conditions and
server chapter-completion rules belong to PR 390. Preview uses local navigation and never calls the position API.

## Longread language versions (PR 596)

Draft settings accept optional `translations: { primary, versions }`. The primary language and
the keys of `versions` use `ru`, `en`, `kk` or `zh`. Each additional language maps field
keys to `{ source, text }`. An empty map adds a language with the same structure and no
translated fields. An entry applies only while its source text matches the field. Draft saves
use the existing revision check. Publish and publish-check responses include
`incompleteLanguages: [{ language, missing }]` when translation settings are present.

Both longread reader routes accept an optional `language` query parameter on `GET .../published`
and an optional `language` field in the JSON bodies for `PUT .../position` and
`POST .../completion`. With no explicit selection, the reader uses the profile language.
Missing fields display the primary text. The reader response for a configured document
includes `language: { primary, requested, available, fallbackChapters, fallbackCover }`.
Its publication revision, chapter anchors, block IDs used for completion, progress and
grades are shared across the language versions.

`GET /longreads/:id/analytics` and `GET /longreads/:id/analytics/export` accept an optional
`language` filter for the most recent reading language in each place. If the requested
version is unavailable, reading is counted under the primary language. Omitting the filter
includes existing records without a recorded reading language. The export's `locale`
parameter controls the workbook labels.

## Longread images, covers and attachments (PR 386)

Files reuse `CourseMaterial`, the existing quarantine/scanner and `MaterialMultipartUploadService`. A nullable
`longreadDocumentId` marks version-owned files; ordinary material lists omit them and every generic material ID
route rejects them (404), including download, replacement and deletion. New file APIs use the lesson's editing
scope (`lessonsCreate`, admin/assigned instructor) and the organization flag.

- `GET /lessons/:id/longread/files?kind=image` and `GET /longreads/:id/files?kind=image` (PR 635) list up to 60 checked pictures of the longread (`scanStatus` `available`, newest first) for «choose from uploaded»; same author roles as upload, the only accepted query is `kind=image`.
- `POST /lessons/:id/longread/files` accepts strict `{ files: [{ fileName, mimeType, sizeBytes }] }`, 1–20 files,
  atomically creates metadata and returns descriptors (`id`, name/type/size, scan status/reason). There is no file
  count limit across the document; existing structured-document size limits still apply. Each file is at most
  50 MiB. Images: JPEG/PNG/GIF/WebP; attachments: PDF/DOC/DOCX/PPT/PPTX/XLS/XLSX. Extension and MIME must agree.
- `GET .../files/:fileId` returns author-visible metadata/scan status, never storage keys or a quarantine URL.
- `POST .../files/:fileId/content` uploads multipart field `file` through the existing 8 MiB buffered path. The form parser reads the file name as Latin-1, so the API restores the UTF-8 name (`repairUploadedFileName`) before comparing it with the declared `fileName`; a Cyrillic or Chinese name no longer ends in 400 «Uploaded file differs from declared metadata».
  `POST .../files/:fileId/multipart` starts the existing 8 MiB-part direct upload from registered metadata;
  `POST .../multipart/:uploadId/complete` accepts ordered `{ parts: [{ partNumber, etag }] }` (at most seven),
  and `DELETE .../multipart/:uploadId` aborts and marks an unattached reservation rejected. The existing size verification and expired-upload cleanup apply.
  A file ID can be uploaded once: a reservation prevents concurrent sessions/replacement. Replacing an image or
  attachment creates a new ID, preserving published bytes. Failed uploads can be removed/replaced in the editor.
- `GET .../files/:fileId/preview` is author-only and requires an available, scanned file of this document.
  `GET .../files/:fileId/download?version=N` uses `lessonsRead` plus existing course scope and the learner reader's
  fresh entitlement check. The requested version must match the learner's pinned version; the file must occur in
  its accessible projection (including covers). Hidden/locked chapter bodies/covers confer no download access.
  Deleted parents, another organization/document, revoked access, unpublished lessons, unavailable scans or the
  disabled flag are 404. Author file preview never pins a version or creates progress/attempts/certificates.

Both URL endpoints return `{ url, expiresIn, fileName, mimeType, sizeBytes }` (existing `S3_PRESIGNED_TTL_SECONDS`, default/max 300 seconds). Images receive inline signed GETs;
attachments force attachment disposition/octet-stream. The browser obtains a fresh URL for each download and
refreshes image URLs before expiry. Signed links remain bearer links until their maximum five-minute expiry.
They are not stored in document JSON or snapshots.

Content is verified before a clean scan verdict can promote a longread file: magic bytes, OOXML central-directory
members and archive safety limits, or the expected OLE document stream for legacy Office. Inspection uses bounded
S3 ranges (at most 1 MiB each), including for multipart files; invalid content is rejected and quarantine removed.
Scanner errors, timeout, infection and missing configuration remain fail-closed. The shared upload registry now
also recognizes legacy Office and PPTX; longread policy additionally checks the filename extension.

`image` content is `{ fileId: uuid|null, alt, caption, width: 10..100, align: start|center|end }`; null is a draft
placeholder. `attachments` contains `files: [{ fileId, label? }]`. Document cover is optional nullable `settings.cover`
with the image shape; chapter cover is optional nullable `cover`. Omission preserves an existing chapter cover;
explicit null removes it. Save validates owned file references and touches their retention timestamp under the draft
transaction. Publish-check/publish refuse missing, wrong-type, pending or rejected files with `file_unavailable`.
Copies remap block identifiers while retaining file IDs. Publication and restore retain cover/file references in
immutable settings/chapter snapshots, so removing/replacing a draft file does not affect a published/pinned version.
The existing editor supplies alt/caption/size/alignment, covers and batches of attachments; text is safely rendered
and decorative images may use empty alt text. RU/EN/KK/ZH and existing role shells are retained.

## Longread audio, video and approved embeds (PR 387)

The same file endpoints/pipeline now accept MP3 (`audio/mpeg`), WAV (`audio/wav`), MP4 (`video/mp4`) and WebM
(`video/webm`). The 50 MiB limit, 8 MiB buffered path, immutable file IDs, malware quarantine, ownership guards,
publication references and fresh entitlement checks are unchanged. Audio/video receive inline signed GETs with
their declared MIME, including range playback; attachments remain forced downloads. A media file cannot be used
as an image/poster/attachment or another media kind, including with an uppercase UUID. Video posters are owned
image references and are retained by snapshots/restore/cleanup like other files.

Known schema-version-1 blocks:

- `audio`: `{ fileId: uuid|null, caption: string }`.
- `video`, file source: `{ source: "file", fileId: uuid|null, poster: { fileId: uuid|null }|null, caption, width }`.
- `video`, direct source: `{ source: "url", url, poster, caption, width }`. URL must be HTTPS, without credentials,
  a non-default port, whitespace or markup, with an MP4/WebM path on a public-form DNS hostname; literal IPs and
  local/internal/test hostnames are rejected. Fragments are removed. This is a browser media URL, never an iframe.
  The server does not fetch the URL or resolve its DNS; this validation does not promise network reachability,
  redirect destinations, codec support or availability of a third-party resource.
- `embed`: `{ source: { provider: "youtube"|"vimeo"|"rutube", videoId }|null, caption, width }`. Width is an integer 10–100,
  caption at most 2000 characters. Null references/sources are draft placeholders and block publication.

`POST /lessons/:id/longread/embed/resolve` accepts strict `{ input: string }` (1–8192 characters), with
`lessonsCreate` and method-level lesson course scope, the existing document and organization flag. It accepts an
HTTPS YouTube/Vimeo/RuTube link or one iframe with quoted attributes. The tokenizer rejects event handlers, `srcdoc`,
style/unknown/duplicate attributes, nested/multiple tags and executable/non-approved URLs. Requested iframe
permissions and URL parameters are discarded. The response is only `{ provider, videoId }`; neither raw HTML nor
an arbitrary iframe URL is saved. YouTube IDs are 11 URL-safe characters, Vimeo IDs 1–12 decimal digits, RuTube IDs 32 hex characters (PR 636). Source
hosts are matched exactly; lookalike suffixes, credentials and non-default ports are rejected.

The reader derives only `https://www.youtube-nocookie.com/embed/:id` or `https://player.vimeo.com/video/:id` or `https://rutube.ru/play/embed/:id`.
External frames load after an explicit click, with `sandbox="allow-scripts allow-same-origin allow-presentation"`,
an explicit fullscreen/PiP/encrypted-media allowlist and a cross-origin referrer limited to the site origin. No
top navigation, forms, camera or microphone permissions are requested. A provider watch link remains available,
including when its frame fails; a loading timeout offers retry. External services may return error pages that the
application cannot inspect across origins. Uploaded/private assets continue to use the existing authorized URL
API; direct external URLs are public author-supplied references, outside private-storage access enforcement.

Audio offers play/pause, mute, volume, keyboard-operable seek, ±15 seconds and 0.75–2× speed shared by the audio
players of one open longread, including chapter changes. Shared speed is a local reading preference, not progress.
Video uses native controls, an optional owned poster, caption and width; unsupported/failed playback offers retry.
Signed URLs are renewed before starting playback when expired, or after an expiry-related media error, preserving
position and audio settings. There is no periodic source replacement during playback. Preview/resolution/control
actions do not create progress, attempts or certificates. Media does not count as chapter completion.

Post-scan inspection is bounded: MPEG Layer III frame headers after bounded ID3 skipping; RIFF/WAVE format and
data chunks (PCM/IEEE float); MP4 box bounds, video track handler, mdat and moov (at most 1 MiB); WebM doctype.
These checks reject signature-only probes and wrong containers and apply to buffered/multipart equally. They do
not decode/transcode files or certify every codec; browser playback errors remain visible. All existing scanner
failure cases stay fail-closed. No migration, new storage provider, upload size increase or permission role is added.

## Longread exercises and versioned final results (PR 389)

The top-level `exercise` block references a question from a test authored in this lesson or attached through a block placement in the same organization.
Authors can select that question or create/edit all seven types in the longread editor. If the lesson has no assessment,
the question writer creates a draft one using the existing assessment model. Image-option questions can be linked;
their options are edited in the existing test editor. Exercises are not allowed inside composite containers.

Content is strict: `questionId` (UUID, null allowed only as an unpublished placeholder), `mode` (`practice` default or
`graded`), `required` (true), `weight` (1–1,000,000 points, default 1), `hint` (≤2,000 characters), `maxAttempts` (1–100,
default 3), `passingScore` (0–100, default 70), `feedback` (`result` default or `answers`). Publication captures block IDs,
question texts/options/keys, scoring rules and parent test limits/thresholds into the immutable revision. The question/options/parent capture uses one PostgreSQL MVCC statement, including when the ordinary test API edits them concurrently. Missing,
deleted, invalid or foreign references produce `question_unavailable`; unpersistable total weights are refused.
Changing a bank question requires republishing, even if the document revision itself did not change. Restoring a version
clones its frozen assessments/questions/options into independent draft records; historical keys and attempts stay intact.

All routes retain the organization flag, authentication, role and existing course/instructor scope guards:

| Route under `/lessons/:id/longread` | Input / behavior |
| --- | --- |
| `GET /questions` | Author-only lesson assessment/question bank, including keys and optimistic question `updatedAt`. |
| `POST /questions` | Author-only `{ revision, question }`; typed definition/options, optional existing question/assessment IDs and `updatedAt`, parent `assessmentPassingScore` and nullable `assessmentMaxAttempts`. Locks the document and question, validates ownership and keys, increments draft revision. Stale data: 409. |
| `GET /exercises?version=N` | Learner's counters and last checked responses/results for unlocked blocks, plus final-test state. No keys before a check. |
| `POST /exercises/:blockId/attempts` | `{ version, requestId: UUID, expectedAttempt: 1..100, answer }`. Uses the shared assessment answer/grading contract and frozen version, never client scores or live draft keys. Returns current state, `acceptedAttemptId` and the original `acceptedResult` (including on replay). |
| `POST /exercises/:blockId/preview` | Author-only `{ revision, answer }`. Pure grading; no pin, progress, attempt, notification or certificate write. |
| `POST /exercises/finish` | `{ version, assessmentId }`; records the eligible final attempt and returns `{ attemptId, state }`. |

Submission locks the user's existing progress row. The namespace includes organization, learner, revision and block.
Same request ID/ordinal/answer replays the original accepted attempt; a different request ID for the same ordinal and
answer also replays it. A changed answer for an occupied ordinal or a reused request ID is 409. A stale/future version
is 409; foreign/hidden/locked blocks, missing entitlement or disabled features are 404. Exhausted block or parent test
budgets are 422. Counters and responses survive reload. The client serializes double clicks and preserves the request
key/answer across network retry; two tabs are serialized on the server. `feedback=result` returns score/pass information
and the learner's own response only; `answers` additionally releases the captured key after checking.

Every component response uses the existing `AssessmentAttempt`/answer records with `countsTowardResults=false`, including
practice. These rows never appear through generic attempts/results, managerial progress aggregates or certificate
eligibility. To finish a test, all visible required **graded** blocks of that assessment must have an answer; at least one
graded answer is necessary. The summary sums each block's best score, with unattempted optional blocks scoring zero.
Passing requires both the captured parent threshold and the per-block thresholds of all required graded blocks.
Practice does not contribute. A fingerprint of the selected best attempts makes repeated/concurrent finishes idempotent;
an improved set of best attempts can create another final result within the captured parent limit. Identical finishes
consume no slot. Practice remains available independently of the parent budget.

The final attempt uses the normal result/notification/certificate recording path; its notification links directly to the recorded result. Answer rows keep frozen question data;
results show the captured labels, option text, weights and keys (only per-block feedback opt-in), plus `longread:
{ lessonId, version }`. Assessment reports add `versions` with per-version counts and averages. Republish never recomputes
existing grades; a started learner stays pinned. The review page displays all seven response formats and links back to
the lesson. The editor's publish action requires a saved draft. Chapter/lesson completion gates remain PR 390: submitting
or finishing a test does not synthesize chapter completion or rewrite reading position.

## Longread Continue and server chapter progress (PR 390)

Top-level `continue` blocks use strict `{ mode: "free" | "answered" | "correct", minViewSeconds: 0..86400 }`,
with defaults `free` and 0. Multiple buttons are allowed in a chapter; composite containers do not accept them.
The editor exposes the condition and minimum time. Published revisions capture Continue IDs/settings just like exercises.

A button opens the following fragment of its chapter. The reader sends only the prefix through the first unaccepted
button; later questions/files/headings are absent, and exercise/file APIs retain that same access boundary. Conditions
inspect only visible exercises **above that button in the same chapter**, including practice: `answered` requires any
recorded response, `correct` requires a fully correct response (partial credit/passing threshold alone is insufficient).
An earlier correct response remains sufficient after later errors. Accepted buttons stay accepted; a wrong B never
revokes the accepted A. A later button cannot be posted before earlier buttons. `free` skips the answer condition but
still checks its minimum time and preceding file availability.

`POST /lessons/:id/longread/completion` accepts strict `{ version, chapter, blockId? }`, under the same authentication,
`lessonsRead`, course/instructor scope, organization flag and current entitlement as the reader. `blockId` accepts a
Continue action; omission completes the chapter. A missing/foreign/hidden block or inaccessible chapter is 404, a
changed version is 409, and unmet conditions are 422 with structured `reasons`. Client timestamps, elapsed time,
user IDs, scores or completion flags are rejected. The result is the updated reader document with `completion`.

The PostgreSQL progress-row lock serializes reads, bookmarks, Continue, exercise attempts and completion for a learner.
Chapter opening stores a database timestamp once. Minimum time means server wall-clock time since that opening,
including time away from the tab; it is not an assertion of attention. Reload/two tabs cannot reset or double the timer.
Completing requires all visible Continue actions, a response to every required exercise in the chapter, and available
referenced files. Replays retain completion timestamps and never add duplicate completed chapters.

For `requiredChapters=N>0`, the first N visible chapters are mandatory; 0 means all visible chapters. Hidden chapters
never count. Sequential order requires every preceding visible chapter to be completed. Free order allows optional
chapters out of order once required predecessors are completed. Both URL reads and position/completion APIs enforce
this policy; the old cursor frontier is only a bookmark and cannot grant access. Progress percentage is the fraction
of completed required chapters. A lesson becomes completed when that fraction is 100%; optional chapter completion
cannot change that timestamp. Assessment grades/certificates remain the separate PR 389 result contract.

Existing `Progress.longreadReadingState` JSON stores a `learning` map keyed by immutable version number. Each entry
contains chapter server timestamps, accepted Continue IDs and the exact checked public summary. No new table or DDL
migration is needed. New learners use the latest publication, started learners keep their pinned version; changing
publication never rewrites earlier chapter/assessment results. Pre-390 completed records for versions without Continue
blocks retain completion; merely visited chapters are never converted into completion. `POST /progress` refuses
longread lesson writes for every role: only the longread completion flow may compute that progress.

Reader responses add `completion: { version, percentage, completed, requiredCount, completedCount, chapters }`.
Chapter entries include anchor/title, required/access flags, completion timestamp, gate state and reasons
`unanswered`, `incorrect`, `exhausted`, `file_unavailable`, `time`, `locked`, `continue_required`. The reader shows
«Готово / Не завершено», reasons, chapter completion and refresh controls; waiting uses refreshed server state. Refresh and completion errors belong to the current lesson/version/chapter/preview scope only: navigating clears the previous error, and a late failed request cannot overwrite a newer successful refresh or the state of another chapter. This client-side recovery does not change server completion rules.
Author preview shows all content, bypasses Continue conditions explicitly, and never writes learning progress.

`GET /progress`, `GET /progress/:id` and `GET /reports/summary` project the same last server-checked summary as
`longread`, without internal timers or other version histories. Existing tenant, instructor/course and manager/team
filters remain. The admin report shows lesson, version and per-chapter reasons in an expandable full-width card below the table; CSV adds these fields when longread
rows are present and retains the ordinary export shape when absent. File-state changes appear after the next server
reader/check refresh; the persisted report is the same checked snapshot, not a second calculation.

### Checklist numbering (PR 423)

`Checklist.showNumbering` is a boolean, default `true`. POST `/checklists` and PATCH `/checklists/:id`
accept it; staff/learner checklist responses expose it. The settings editor saves/discards it with the
other sheet settings. The author’s “Groups and criteria” editor keeps its navigation numbers.

Copies and organization templates retain this flag. Assignment freezes it in `templateSnapshot`;
subsequent edits do not change an assigned/started session. Historical snapshots/templates without the
field read as `true`. A legacy instance with no snapshot keeps its existing live-template fallback.

Generated group/criterion prefixes are hidden when `false` in preview (including radio group accessible
names), learner filling, session conduct/overview, detailed report and PDF. The step heading says only
“Criterion”; answer counts and progress totals remain visible. Numbers typed into titles stay intact.
Visible session reports include `checklist.showNumbering`; `groups[].number` and `criteria[].number`
are empty strings when disabled. CSV/XLSX summary labels omit those prefixes too. Scores, ordering,
identifiers and permissions are unaffected. The shared label function controls generated prefixes;
filtering answered items never renumbers the sheet.

### Sheet pictures on the filled-in sheet (PR 437)

`Checklist.showSheetPhotos` is a boolean, default `true`. POST `/checklists` and PATCH `/checklists/:id`
accept it; every checklist and assignment response exposes it. The “Show images on the checklist” box sits in
the sheet-images block on the editor's main tab and is saved or discarded with the other sheet settings.

It is a display setting, not an access rule: the pictures stay in the editor and the files stay readable to
everyone who may see the sheet. It is not frozen in `templateSnapshot` (the pictures themselves are not
frozen either, PR 421), so changing it applies at once to assigned and already started sessions. With `false`
the preview, the observer's session screen and the employee's own pass do not draw the picture strip.
Copies and organization templates retain the flag; templates saved before it read as `true`.

### Employee result and point visibility (PR 426)

`Checklist.showPointsToLearner` is a boolean with default `false` in the database and creation schema;
PATCH is partial. The scoring panel saves/discards it with the other sheet settings (PR 417).
Copies and organization templates retain the flag. Assignment freezes it in `templateSnapshot`;
source edits do not rewrite assigned/started sessions. Historical snapshots without the field read
as `false`; instances without a snapshot use the existing live-sheet fallback.

Employee wire projection applies to `/checklist-instances/mine`, instance detail, free self-start,
answer/clear-answer/skip/photo mutations and explicit finish. Until completion it withholds point fields even if
the opt-in is on, and nulls aggregate percentage/verdict/scored. Once completed, percentage and
verdict are available; point fields are present only for an explicit frozen opt-in. When withheld,
`totalScore`, `maxScore`, criterion/result `points`, scale-level `score`/`points` and scoring `weight`
are **omitted**, including nested sheet/snapshot data. Answer identifiers, required-answer checks,
photos and explanations still work. Context values and feedback answers remain user content.
Client instance/scoring types therefore allow absent point values and a null unfinished result.

Session list/detail expose the frozen flag on `checklist.showPointsToLearner`; optional
`result.totalScore/maxScore` are supplied for completed opt-in results. JSON reports expose
`pointsVisible`; employee reports with `false` omit point fields recursively while keeping
percentages/verdicts. Employee PDF and CSV/XLSX summary cells follow that projection. Internal
calculation/report models retain scores so aggregation remains exact. Staff and assigned observers
keep their existing points in instance reads, reports, PDF and exports regardless of the employee flag.
Recalculation/event history cannot reveal numeric results before completion; staff history is unchanged.
Result notification/email copy and its metadata remain content-free (no result values or points).

The employee list/detail and preview show no numeric result before completion. Preview uses the
explicit Finish action from PR 424. Afterwards a scored sheet shows percentage and Pass/Fail; opting
in adds earned/maximum points. A sheet without points still shows only Completed. Observer conduct
is an authorized staff view and retains points. Stored scores, scoring formulas and access scopes
are unchanged.

## Longread interactions and chapter feedback (PR 597)

- `POST /longreads/:id/interactions` records a batch for standalone reading. `POST /lessons/:lessonId/longread/interactions` uses the course placement. Both require reading access and a chapter already opened in the pinned version. The strict schema takes a random tab token, an increasing batch number, the version, chapter and optional language, up to 60 active seconds, the last block and up to 100 counters. Allowed events are `opened`, `clicked`, `flipped`, `marker`, `step` and `animation`. There are no account identifiers, answer values, questions or reader notes in the telemetry. A successful batch returns `204`. Replaying its number does not add to the totals.
- Existing analytics and XLSX export apply the place and language filters to active chapter time, block opens and actions, and last blocks of unfinished sessions. An exit appears after 30 minutes of inactivity and is shown for up to 30 days. Managers see aggregates from the groups they currently manage, using the reader's active group memberships at collection time. Instructors' course placements follow the same scope as the existing analytics.
- `GET/PUT /longreads/:id/chapter-feedback` and the corresponding `/lessons/:lessonId/longread/chapter-feedback` return the signed-in reader's own feedback for the chapter and place. The rating is `useful` or `unclear`. A question is optional and limited to 500 characters. Once sent, its text remains fixed. The author receives an in-app notification when the question is first saved.
- `GET /longreads/:id/analytics/feedback` is paginated and filters by place and language. `PUT /longreads/:id/analytics/feedback/:feedbackId/reply` saves one author reply of up to 500 characters and sends it to the reader as an in-app notification. These two routes use the existing `longread.edit` permission and authoring scope. Reader routes use `longread.read`. Managers with authoring access remain team-scoped. Workbook sheets contain interaction aggregates and the existing analytics, while personal feedback stays in the feedback inbox.
- A daily job removes interaction totals older than 365 days, session positions after 30 days and feedback with its notifications 365 days after the last change.

## Longread reactions

- A `reaction` block holds a question of up to 300 characters and two to six emoji. `GET /longreads/:id/reactions` and `/lessons/:lessonId/longread/reactions` return, for every reaction block of the published version, the counts per emoji and the caller's own emoji, separately for each place (a course or reading on its own).
- `PUT /longreads/:id/reactions/:blockId` and the lesson variant take `{ "emoji": "👍" }` or `{ "emoji": null }`: one emoji per person per block. An emoji the block does not offer is rejected. Both routes need reading access (`longread.read`). Reactions are removed together with the longread or the account.

## Longread block comments

- `GET /longreads/:id/comments` returns up to 500 comments of the draft, oldest first: `id`, `blockId`, `author` (name), `text`, `createdAt`, `resolvedAt`, `canDelete`. A comment of a removed block stays in the list.
- `POST /longreads/:id/comments` takes `{ "blockId", "text" }` (1–2000 characters); the block must belong to the draft. `PUT /longreads/:id/comments/:commentId` takes `{ "resolved": true|false }`. `DELETE` removes a comment: the author their own, an administrator any. All four need editing access (`longread.edit`) and answer with the whole list.

## Saved longread blocks

- `GET /longread-saved-blocks` lists up to 200 own blocks of the organization's authors, newest first: `id`, `name`, `type`, `author`, `createdAt`, `canDelete`.
- `POST /longreads/:id/saved-blocks` takes `{ "blockId", "name" }` and keeps the block (a section with everything inside it too) with its own copies of the files under `saved-blocks/`. A block with a test is refused (`400`), as is a file that is not ready (`400`); the limit is 200 (`409`). The reason is in `error.details[0].code`: `longread_saved_block_test`, `longread_saved_block_file`, `longread_saved_blocks_limit`.
- `POST /longreads/:id/saved-blocks/:savedId` copies the files into that longread and returns `{ type, schemaVersion, title, content, settings? }` with new inner ids; nothing changes in the draft until the editor saves it.
- `DELETE /longread-saved-blocks/:savedId` removes a block and its copies: the author their own, an administrator any.

## Planned publishing

- `GET /longreads/:id/publish-schedule` returns `{ publishAt }` (`null` when nothing is planned). `PUT` takes `{ "publishAt": "<ISO time>" }` within the coming year and also returns `reasons` — what would stop publishing today. `DELETE` cancels. All need editing rights on the longread.
- The worker process looks once a minute and publishes the draft as it is at that moment, on behalf of the person who chose the time. That person receives `longread_schedule_published` or `longread_schedule_failed`. Publishing or unpublishing by hand cancels the plan; a deleted or archived longread is not published.

## Certificate of a standalone longread

- `settings.certificate = { months }` (0 = unlimited) is part of the published version. When a reader completes the longread on its own (not inside a course), a certificate is issued with `longreadId` instead of `courseId`; `course` in certificate responses then holds the longread's id and title.
- It is renewed only by a pass started after it. Ahead of the end the expiry sweep reopens the reading once and notifies the reader (`longread_reset`); `POST /certificates/:id/reassign` does the same on request. Listing, PDF, verification and revoking work as for course certificates; an instructor sees those of the longreads they write or use.

## Longread templates (PR 598)

- `GET /longreads/templates?language=ru|en|kk|zh` returns `builtIn` (ready-made templates in the requested language: id `builtin:<name>`, name, description, accent, icon, `art` — the built-in illustration that stands for the template, chapter count, up to 8 chapter titles, a text preview of up to 160 characters) and `organization` (the templates of the caller's organization, newest first, each with `canDelete`). Ready-made templates are code data and have no table; since stage 28.11 there are eight (`instruction`, `regulation`, `onboarding`, `case`, `fire`, `service`, `product`, `security`), built from illustrations and visual blocks.
- `POST /longreads` accepts `templateId` and `language` next to the title and folder. The longread gets the chapters, blocks, settings and look of the template with new chapter, block and anchor identifiers; inside block content new ids are given too, and what points at them (`characterId` of a dialogue line, `target` of a 360° point) follows. It keeps no link to the template. An unknown, deleted or foreign template answers `404`.
- `POST /longreads/:id/template` saves the draft of a longread as an organization template (`name` up to 120 characters, optional `description` up to 500, `language` of the note placeholders). Whoever may edit the longread may save. A template holds no files, tests, results, progress, other language versions or cover: a block with a file or an exercise becomes a note in the author's language, a `continue` block that needs a test becomes a free one, and the settings drop translations, grading and custom fonts. Files are never copied. The limit is 200 templates per organization (`409`, code `longread_templates_limit`).
- `DELETE /longreads/templates/:templateId` soft-deletes a template; the administrator may delete any, an instructor only their own. Longreads made from it stay as they are. All four routes use the same permission as creating a longread (`lessonsCreate`) and are audited as `longread.template_saved` and `longread.template_deleted`.

## Offline longread chapters (PR 602)

- `GET /lessons/:id/longread/files/:fileId/offline-content` streams media from a course chapter. `GET /longreads/:id/files/:fileId/offline-content` handles standalone reading. Both accept `version`, `chapter` and optional `language`. The file must have passed scanning and be referenced by the visible chapter content or reader settings of the pinned version. Responses carry `Cache-Control: private, no-store`.
- `POST /longreads/offline-check` with `{ "places": ["<lessonId>" | "longread:<longreadId>"] }` (1 to 200) answers `{ "unavailable": [...] }`: the saved places the person may no longer read, by the same decisions as reading them online. Nothing is written. The client removes those copies; a failed request removes nothing (stage 28.19).
- Both reader `PUT …/position` routes accept optional `scrollFraction` from 0 to 1. Offline replay supplies `offline.userId` and `offline.occurredAt` in Unix milliseconds. The server matches the user to the session and compares position timestamps under the progress row lock. Ordinary reads retain the language used for analytics, and an older offline position preserves the current position and language.
- Replay with `offline.complete: true` uses the existing chapter completion rules. A repeated completion preserves its first completion time. Progress resets invalidate older offline events. The replay cannot submit exercises or pass a Continue gate.

## Library tabs, archive and copy (PR 637)

- `GET /longreads?scope=all|mine|others|archive` adds the library tabs: `mine` = created by the caller, `others` = created by someone else, `archive` = only archived ones; every other scope hides archived longreads. Each item also carries `archived`, `version` (last revision number of the document), `readers` and `completed` (people who started and finished it: standalone readings plus course progress of the places it is used in; a person who read it both ways is counted in each).
- `POST /longreads/:id/archive` and `POST /longreads/:id/restore` (author or administrator; roles of `lessonsCreate`) set or clear `Longread.archivedAt`. An archived longread keeps its places, versions and learners' progress. Audit: `longread.archived`, `longread.restored`.
- `POST /longreads/:id/copy { title }` (1 to 200 characters; author or administrator) makes a new standalone longread from the draft of the source through the exchange export and import, so files, tests and exercises get their own copies. Returns the new longread like `POST /longreads`.

## Lesson after a mistake (stage 28.11)

A test (`remedial` in its settings: `longreadId`, `topics`, `dueDays`, `recheck`) and a checklist (`remedialLongreadId`, `remedialDueDays`, `remedialRecheck`; `remedialLongreadId` of an item overrides it) can name a lesson: a published standalone longread. A failed attempt that counts, or a finished check with a failed item, assigns it (`LongreadAssignment.source = 'remedial'`, notification `remedial_assigned`); a lesson finished before is reopened and the old result goes to the reset history. The same mistake assigns a lesson once. When every lesson of one mistake is read and `recheck` is on: a test whose attempts are used up gets one more (`AssessmentAttemptGrant`), a check is assigned again, a check led by an observer is announced to the observer (`remedial_recheck`, `remedial_recheck_observer`). Guests of a public check get nothing.
