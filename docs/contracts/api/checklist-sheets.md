# Checklists: observation sheets

> **Статус:** `CURRENT` human semantics / invariants of one area of the API. The index with every section title is [`../API_CONTRACTS.md`](../API_CONTRACTS.md); the API surface authority is the runtime OpenAPI plus controllers, as stated there.

Evaluation scales, feedback section and answer sets, description and author text, the observation-sheet builder and its preview.

## Checklist evaluation scales (PR 293)

PR 343/344 additions: `POST /checklist-scales/:id/copy` (optional `{ name }`, default `<name> (copy)`) creates
an independent, active, non-default scale with the same levels -- the way to change a scale that is in use or
the default one. Responses carry `inUse` (see the "used" rule below) and `isDefault`. Every organization has at
most one protected default "Yes/No" scale (two levels, 0 and 100 points, text in the language of the user who
first opened the library): `GET /checklist-scales` creates it idempotently, lists it first, and `PATCH`,
`archive` and `DELETE` on it answer 400. PR 358 makes the criterion's resolved scale the scoring
source: the selected level's `score` is earned points, and the greatest level score is the maximum.
It takes precedence over the checklist's `scoringMode`/`scaleLevels`. Without a criterion scale,
the existing checklist-level scale, `sum_points` and `all_required` behavior is unchanged.

PR 416 adds the checklist mode `scoringMode='none'` ("Without points"; Prisma enum value added by migration
`20261103140000_checklist_scoring_mode_none`). Such a sheet never has a score: `totalScore`/`maxScore` stay 0,
`scored=false`, `percentage=0`, `passed=false` and the pass threshold is ignored, whichever formula a session
uses. A criterion may still have a scale as a set of answers; its points are not counted. Completion still
requires every required criterion to be answered. The session report carries `summary.scoringMode`
(`passed=null`, criterion `score`/`maxScore` = `null`, group `percentage=null`) and the PDF prints "Completed" and the
number of answered criteria instead of the ring, points and verdict. `result.withoutPoints` on a session
projection lets lists say "Completed" instead of "Not scored". Assigned checks keep the mode frozen in their
snapshot; changing the sheet mode never touches them.

Tenant-scoped, reusable evaluation scale library (`GET/POST /checklist-scales`, `GET/PATCH/DELETE
/checklist-scales/:id`, `POST /checklist-scales/:id/archive`) -- coexists with, and never touches,
the pre-existing per-checklist `scoringMode='scale'` + `Checklist.scaleLevels` JSON mechanism.
A `ChecklistScale` has ordered `ChecklistScaleLevel` rows (`value`/`label`/`score`); a
`ChecklistItem` optionally references one via `scaleId` (per-criterion, not per-checklist -- this
is deliberately independent of `scoringMode`, which stays checklist-level). Create/update always
replace the full level set (never a partial per-level patch -- levels have no identity a caller
can address individually); a scale needs at least 2 levels, and level `value`s must be unique
within the scale.

Lifecycle is create/edit/archive, plus `DELETE /checklist-scales/:id` (204) only while no
`ChecklistItem` in any checklist references the scale; otherwise 409 and the caller must archive
instead (`ChecklistItem.scaleId` is a `RESTRICT` foreign key). PR 369 permits editing a scale
already used by assigned checklists: new/not-yet-started sessions use the updated definition,
while sessions already started or finished retain their snapshot. Archived and protected default
scales cannot be edited (400); default scales cannot be archived or deleted. Copy creates an
independent active scale. Archiving keeps the levels and existing references intact; it hides the
scale from selection for new checklists. Repeated archive is idempotent.

PR 404 adds library metadata to list/get responses: `createdBy`, `createdAt`, `creator`
(`id`, `firstName`, `lastName`, or null), `usageCount` (distinct referencing checklists, not criteria),
and `usedByChecklists` (`id`, `title`). Queries are batched and scoped to the organization.
Usage counts include all references that can prevent deletion; links exclude deleted sheets and
sheets in folders the caller cannot see, using the existing folder-tree visibility policy.
`inUse` keeps its prior meaning: used by an assigned checklist. No new endpoints or permissions.

The standalone library is `/admin/checklists/scales`, with `/new` and `/:scaleId` pages. It is a
third checklist tab, with no new sidebar item. Admins/managers manage scales; instructor and mentor
library routes (`/instructor/checklists/scales`, `/mentor/scales`) expose a read-only view. The API
continues to enforce existing `checklistsRead`/`checklistsCreate` policies (observer authoring
permissions used by the old builder are not revoked). The standalone page and the builder dialog
share `ScaleEditor`: 255-character name, ordered levels, scores and colours, common validation.
The page adds a live preview, usage links, archive/delete confirmation and server-error recovery;
a failed save retains the draft. Successful saves navigate to a freshly loaded list with a status
message. The existing builder reloads scale choices when opened or after dialog changes; archive
filters still apply. The Answer Sets switch opens the separate reusable feedback-answer library (PR 405).

Snapshot integration: at assignment time (`ChecklistsService.assignChecklist`/
`bulkAssignChecklist`, and the legacy pre-snapshot fallback path), every item's `scaleId` is
resolved against the live `ChecklistScale` table exactly once and embedded into the instance's
`templateSnapshot` as `scale: {id, name, levels}`. This is the *only* place a live scale lookup
happens -- every reader (scoring, review, display) reads the already-resolved `scale` back out of
the snapshot, never re-queries `ChecklistScale`, so a later edit or archival of the scale can never
retroactively change an already-assigned instance. `POST /checklists/:checklistId/instances`
(publish-time validation, via `updateChecklist`/`ensurePublishable`) rejects publishing a checklist
whose items reference an archived scale (400) -- this only blocks a *new* publish attempt; a
checklist that was already published while its scale was still active keeps working exactly as
before, since its instances already snapshotted the scale as it looked at assignment time.

PR 358 scoring/completion details:
- `scaleLevel` must match a value in this criterion's frozen `scale.levels`; a value belonging
  only to another criterion or the live scale is rejected with 400 before the result is written.
- A selected zero-score level (including "No") is a valid answer and satisfies the answer
  requirement; photo evidence is still required when configured. It is reviewed normally and
  must not be auto-skipped. Missing or invalid levels do not satisfy the criterion.
- Each non-skipped criterion contributes its own earned/max multiplied by its weight. Rejected
  answers earn zero; explicit/automatic skips exclude both earned and max. Recalculation reads
  level scores from the immutable snapshot, not a submitted point value or today's scale library.
  The `criteria` formula continues to count each valid selection, including zero-score levels,
  once without weights. Assignment and bulk assignment seed the same per-criterion maximum.
- `POST /checklists/:checklistId/items` with omitted `scaleId` idempotently obtains the tenant's
  protected Yes/No scale and stores its ID. First creation follows the caller's locale. Explicit
  `scaleId: null` opts into the legacy checklist scoring; existing criteria, template/group copies
  and snapshots are not backfilled. PR 414: the checklist editor always sends `scaleId: null` when it
  adds a criterion (the scale is a per-criterion switch there), so criteria created in the editor have
  no scale until the switch is turned on; the API default for an omitted `scaleId` is unchanged. `PATCH` omission retains the current reference.
- PR 457: the explanation rule can also be set once on an evaluation scale. `POST /checklist-scales` and `PATCH
  /checklist-scales/:id` accept `noteRule` (`off` | `on_answers`), `noteAnswers` (level values of that scale as strings,
  at least one when `on_answers`, 400 otherwise) and `noteRequired`; list/get return the three fields (columns
  `note_rule`, `note_answers`, `note_required` of `checklist_scales`, default `off`; the default Yes/No scale keeps
  `off`). `copy` copies the rule; editing the levels drops answers that are no longer levels and switches a rule left
  without answers off. A criterion created without `noteRule`/`noteAnswers`/`noteRequired`, or switched to another
  scale while its rule is `off` and the request sets none, takes the scale's rule; criteria that already exist do
  not change when the scale's rule changes. `POST /checklist-items/:id/apply-note-rule` (`checklistsCreate`, editor of
  the sheet) copies the criterion's `noteRule`, `noteAnswers` and `noteRequired` to the other non-deleted criteria of the
  same checklist with the same scale in one statement and answers `{ updated }` (400 when the criterion has no scale);
  started sessions keep their snapshot.
- PR 415: `POST /checklists/:checklistId/items` and `PATCH /checklist-items/:id` accept `description` (up to 2000
  characters, `null` clears), `descriptionEnabled`, `noteRule` (`off` | `always` | `on_answers`), `noteAnswers`
  (strings: level values such as `"2"`, and `"unchecked"` for a plain tick box; at most 50) and `noteRequired`.
  `on_answers` needs at least one answer (400 otherwise) and a level must exist in the criterion's scale. The
  fields are part of the frozen snapshot, are copied with a criterion, group, sheet, template and organization
  template, and default to "description off, rule `off`" for everything saved earlier. The explanation is the
  result's existing `comment`. `PATCH /checklist-instances/:id/items/:itemId` answers 400 `An explanation is
  required for the criterion "<text>"` when the rule requires an explanation for the answer being saved (or for the
  answer already on file when only the comment is saved) and the comment is empty; completion, `finish` and
  session completion treat such a criterion as unanswered. Reports (screen, PDF, CSV) already print the comment
  next to the answer; the description is never printed as an answer.
- Comment/photo metadata-only result saves retain the answer, points and skip/review state; a
  comment before an answer does not invent a selected level. Answer changes still reset review.
- No migration, background job or read-time recomputation rewrites completed scores or reports.
  The existing explicit, audited administrator recalculation remains available and uses the
  frozen criterion definitions, even for a snapshot created before this correction. Changing or
  archiving a live scale never replaces those definitions. No existing snapshot is rewritten.

No new role policies -- `checklist-scales` routes reuse `checklistsRead` (list/get) and
`checklistsCreate` (create/update/archive), the same policies that already gate checklist/item
CRUD, since managing the scale library is the same class of action as managing checklists
themselves.

## Checklist feedback section and answer sets (PR 405)

The «Обратная связь» section of a sheet is configurable. `Checklist.feedbackLayout` (JSON, `null` = the classic three text fields
`strengths`, `developmentAreas`, `nextSteps`) is set through `feedbackLayout` on `POST /checklists` and `PATCH /checklists/:id`
(`null` resets to the classic fields). Shape: `{ title?: string, fields: Field[], sections: Section[] }` (root title up to 255 characters; absent = localized Feedback heading), a section is
`{ id, title, fields, sections }` nested at most 3 levels, a field is `{ id, kind: 'text' | 'choice', title, required, answerSetId?, multiple?, builtin? }`.
Ids are `[A-Za-z0-9_-]{1,64}` and unique in the layout; at most 30 fields and 30 sections; a `choice` field needs `answerSetId`; an untitled
field is allowed only for a built-in field (`id` equal to `builtin`), whose title the client localizes. Every referenced answer set must belong to the
organization and be active (a sheet may keep an archived set it already used); otherwise `400`.

**Answer sets** (`GET/POST /checklist-answer-sets`, `GET/PATCH/DELETE /checklist-answer-sets/:id`, `POST /checklist-answer-sets/:id/archive`,
`POST /checklist-answer-sets/:id/copy`) are a separate library, not scales: `{ name, options: [{ id, name, description }] }` with 1-50 options and no
scores or colours. Responses add `inUse`, `usageCount` and `usedByChecklists` (sheet titles for administrators only; everyone else gets `[]`).
Edits and archiving are allowed while sheets use the set (a started or finished session keeps its snapshot copy; a session that has not started yet picks
up the edit, like scales in PR 369); `DELETE` (204) is refused with `409` while a sheet's layout references the set. Reads reuse
`checklistsRead`, writes `checklistsCreate`; audit actions `checklist_answer_set.created|updated|archived|deleted|copied`.

**Block appearance (PR 422).** `Checklist.appearance` (JSON, `null` = the standard look) is set through `appearance` on `POST /checklists` and
`PATCH /checklists/:id` (`null` clears it) and is returned on the checklist. Shape: `{ blocks?: { header|info|group|item|feedback: Style }, overrides?: { [groupOrItemId]: Style } }`,
where `Style` is `{ color?, background?, borderColor?: "#RRGGBB", borderWidth?: 0-4, radius?: 0|6|12|20, padding?: 8|12|16|24 }`. The server does not reject
other values, it cuts them (unknown kinds, non-UUID override keys, colours that are not `#RRGGBB`, numbers outside the sets); a document over 40000
characters answers `400`. A copy of a sheet and an organization template keep `blocks` but not `overrides` (their ids belong to the original
sheet). Assigning freezes `appearance` into the instance snapshot; older snapshots read as the standard look. The report PDF does not repeat it. PR 442: `feedback` is the look of the whole feedback section (no override, one instance); a look saved without it reads as before.

**Snapshot and answers.** Assigning freezes `feedbackLayout` and the used answer sets (`feedbackAnswerSets`) into the instance snapshot; a snapshot made
before PR 405 reads as the classic fields (required only when `feedbackRequired`). `PATCH /checklist-sessions/:id/feedback` accepts, besides the
three classic keys, `answers: { [fieldId]: string | string[] | null }` (text, or option ids of a choice field; `null` or an empty list clears),
validated against the frozen layout: unknown field, wrong value kind, text over 4000 characters, an unknown option or several options for a single choice
field answer `400`; any answer while the section is off also answers `400`. The stored `feedbackAnswers` (JSON by field id) is returned on the session; the
classic keys are still mirrored into `strengths` / `developmentAreas` / `nextSteps`. Completing a session requires every `required` field of the frozen
layout (`422`); a sheet without a layout keeps the PR 368 rule (strengths and development areas when `feedbackRequired`). Session detail adds
`feedback: { layout, answerSets } | null`, the report adds `feedbackForm: { layout, answerSets, answers } | null` next to the legacy `feedback`. The
learner mask hides `feedbackAnswers` together with the classic fields. Copying a sheet and saving/using an organization template carry the layout; a template
drops choice fields whose answer set has been deleted since. PDF, XLSX/CSV and the screens render sections and answers from this frozen data, including choice names and descriptions; exported rows distinguish fields with different section paths. Default layouts retain the classic export shape.

**Authoring and reading.** The sheet editor provides an editable root heading, text/choice fields, per-field requiredness,
sections nested up to three levels, sibling drag ordering with keyboard/button alternatives, deletion and reset to defaults.
The old global feedback-required toggle applies to the default layout; a custom layout uses each field's required flag.
The Answer Sets switch under Evaluation Scales opens `/admin/checklists/answer-sets`,
`/instructor/checklists/answer-sets` or `/mentor/answer-sets`; `/new` and `/:setId` provide standalone editors.
Archived sets are read-only (copy to edit); failed saves retain the draft. The preview uses the current draft and never submits answers.
The observer saves custom answers after 800 ms idle or with Save feedback; optimistic versions and explicit retry on failure remain.
Completion stays blocked until mandatory answers are saved. Session reports, PDF, CSV/XLSX and the learner's permitted result
view use the snapshot layout and option descriptions; user-authored labels are never translated, defaults support RU/EN/KK/ZH.

## Checklist description formatting (PR 420)

The existing description strings of a sheet, criterion hint and checklist-level scale levels accept limited inline markup.
No DDL or permission changes: sheet editing and snapshots retain their existing rules. PR 427 extends this contract to author content below; answers remain plain text. Creation/update of sheets, hints and organization-template descriptions sanitize input on the server.
Allowed output consists of paragraphs/line breaks, strong, emphasis, underline and spans with `font-size` (14, 16, 20 or 26 px),
`color` (`#RRGGBB`) and `text-transform: uppercase`. Source character case is preserved. Scripts, foreign namespaces,
links, images, event attributes and other styles are removed; Word emphasis is normalized. The same parser is used for
safe display of historical stored strings; React text nodes render the result, with no raw HTML insertion.
Text alignment (PR 438) is one value per field, stored on the wrapping paragraph as `<p style="text-align:center|right|justify">`;
left is the default and is never written, so stored texts are unchanged, and any other `text-align` value is dropped. No DDL.

Limits are checked after sanitization against displayed text: 2000 characters for sheet/hint/template descriptions, 500 for
scale-level descriptions. Raw and sanitized markup are bounded to 24000 characters. Plain strings continue to display as
plain text, including line breaks; unformatted editor output stays a plain string.

The author selects text and opens a formatting dialog by right-click, long press, Shift+F10 or the menu key.
Ctrl+B/I/U work in the editor. Without a selection the native context menu is retained; Esc closes formatting and restores
the selection (including inside the criterion dialog). Five presets meet AA contrast on white; a custom low-contrast colour
shows a warning and remains selectable. Controls support RU/EN/KK/ZH and narrow viewports.

Session reports add optional `checklist.description`, criterion `description` and `levelDescription`, sourced from the
assignment snapshot and omitted while result visibility hides the report. Preview, learner cards, session conduct and
report views render these styles. PDF includes a description section with the same emphasis, case, size and colour;
CSV/XLSX append description rows as plain displayed text. Old reports without descriptions retain the previous layout.

## Checklist author text fields (PR 427)

`@lms/shared/rich-text` provides `richTextSchema(limit, minimum)` and `plainText`. The existing safe markup contract now
also covers sheet/template titles (200 visible characters), group titles and general-information labels (120), criterion
text (500), extra-photo captions (200), feedback section/field titles (255) and answer-option descriptions (2000).
Required titles/labels must contain visible non-whitespace text after sanitization. The 24000-character raw/output bound
is independent of visible-text limits. Answer-option names, answers, comments and context values retain their previous
plain-text contracts (PR 428 is separate). Existing plain strings and assigned snapshots are not migrated or rewritten.

PR 429 extends the same sanitized markup contract to descriptions and messages of other modules: course (1000), lesson
(1000), course material (1000), assessment description and pass/fail messages (2000), group (500), department (1000)
and position (1000) descriptions. Entity names stay plain text; certificates, emails, lists and search use `plainText`.
Legacy plain strings are returned unchanged.

PR 430 brings the same formatting window to longread blocks. A text run (`runs` of paragraph, heading, quote, note, list
items and table cells) may now carry `color` (`#RRGGBB`), `size` (one of 14, 16, 20, 26) and `uppercase` next to the
existing `bold`, `italic`, `underline`, `code` and `href`; any other value is rejected. Captions of quote, image, audio,
video and embed blocks and the text and hint of an exercise (`text` of a longread question, `hint` of the exercise block)
use the sanitized markup contract of `richTextSchema` (visible-length limits unchanged). Old documents with plain strings
and runs without styles stay valid and are shown unchanged.

PR 439 adds the optional `align` (`center`, `right` or `justify`) to the content of paragraph, heading, quote, note and list
blocks (one value per block; left is the default and is never stored, any other value is rejected, table cells have none).
Old blocks stay valid. Where text alignment works: sheet and other-module descriptions that use `RichText` (PR 438), longread
text blocks in the editor and the reader, and the descriptions in the PDF session report (centre, right, justify with the
last line left). Lists, tables of contents, e-mails and XLSX cells keep plain text.

`RichTextField` supports single-line and multiline author fields using the same localized formatting controls. Single-line
Enter inserts no paragraph and pasted lines are joined with spaces. Inline rename retains commit-on-blur/Enter, Escape,
retry and validation; opening formatting does not commit the field. Read-only author fields disable editing explicitly.
`RichText` renders allowed marks in page titles, criteria, context labels, feedback, captions, preview and session reports.
PDF uses the same marks and width-aware measurement in headings and table cells. Lists, selectors, accessible names,
reminder messages and CSV/XLSX cells use visible plain text. Name search and client sorting operate on visible text;
server session search selects tenant-scoped title/id candidates before applying the existing authorized paginated query.
Copies, organization templates and assignment snapshots preserve markup as string content; later edits do not relabel
existing snapshots. No role, scoring or database-schema changes are introduced.

## Checklist observation-sheet builder (PR 296)

Backend for the admin "Observation Sheet Builder" screen -- criterion grouping, an observer-filled
"general info" step, and two checklist-level defaults that feed the session wizard/employee
pre-session view. No new role policies: every new/extended route below reuses `checklistsRead`
(list) and `checklistsCreate` (create/update/copy), the same policies that already gate
checklist/item CRUD.

**Checklist-level settings** (`POST/PATCH /checklists`, `POST/PATCH /checklists/:id`, extended,
not new routes): `contextFields` (`{id, label, type: 'text'|'textarea'|'date', required, order}[]`,
max 20 -- observer-filled fields shown before a session's criteria; a `select` field type is a
deliberately deferred gap, see the implementation plan), `defaultLocationCapturePolicy` (nullable
`off`/`optional`/`required` -- a per-checklist override of the org-wide
`ChecklistWorkplaceSettings.defaultGeolocationPolicy`; not yet consumed by the session-create
wizard's own default, storage only in this PR), `preSessionVisibility` (`full`/`structure_only`/
`none`, defaults to `structure_only` -- a new axis distinct from `ChecklistFeedbackVisibility`,
which governs when *feedback* becomes visible after a session; this one governs the sheet's
*structure* beforehand. Not yet consumed by any employee-facing screen -- storage only in this
PR, consumption is PR 298's scope).

**Access mode (PR 353)** (same checklist create/update routes, copied by `POST /checklists/:id/copy`):
`accessMode` is `assigned` (default; the checklist reaches people only through assignments and
observation sessions, exactly as before) or `free` (a published checklist that any signed-in user of
the organization starts for themselves). It affects only catalog visibility and self-start and is not
frozen into `templateSnapshot`. `GET /checklists/free` (policy `checklistsStartFree`, every role)
returns the caller's organization's published, non-deleted `free` checklists as
`{ id, title, description, itemCount, activeInstanceId, activeInstanceStatus }` -- never the criteria
themselves; `activeInstanceId` is the caller's own unfinished instance (`assigned`, `in_progress` or
`submitted`) or `null`. `POST /checklists/:id/start` (same policy; optional body `{ workplaceToken }`, stage 28.7) creates a
`ChecklistInstance` whose `userId` and `assignedBy` are always the caller, with no due date, reviewer
or session; if the caller already has an unfinished instance of that checklist it is returned
instead (idempotent, serialised by a per-(checklist, user) advisory lock so parallel requests create
exactly one). A checklist that is not `free`, not published, deleted or in another organization
answers 404; with the token of a workplace code of the caller's organization that opens this checklist
(not a point of the map alone) an `assigned` checklist starts too. Switching a checklist from `free` back to `assigned` removes it from the catalog but
keeps instances already started; a completed instance does not block starting a new one. Audit
action `checklist_instance.started_free` is written only when an instance is created.

PR 354 adds `pinned` (boolean, default `false`) to the checklist and to each catalog entry; the
catalog orders pinned checklists first, then by title. `PATCH /checklists/:id` accepts `pinned`: a
new pin needs a published `free` checklist (otherwise 400) and at most 8 pinned checklists per
organization (`MAX_PINNED_CHECKLISTS`; the 9th answers 409, serialised by a per-organization
advisory lock so parallel requests cannot exceed it); unpinning is always allowed. A checklist that
stops being `free` or published is unpinned in the same update, and a copy is never pinned.

PR 355 adds an optional cover image. `POST /checklists/:id/cover` (`checklistsCreate`, multipart
field `file`) accepts JPEG, PNG, GIF or WEBP up to `MAX_BUFFERED_UPLOAD_SIZE_BYTES` (the same limits
as item photos); the content signature is checked, so a renamed or mislabelled file is 400. A new
cover replaces the previous one (the old object is deleted best-effort); `DELETE
/checklists/:id/cover` removes it. `GET /checklists/:id/cover` (any authenticated role) returns
`{ url, expiresIn }`, a signed URL valid for 300 seconds: staff get the cover of any checklist of
their organization, a learner only that of a published `free` checklist or of one assigned to them;
anything else, another tenant or a checklist without a cover is 404. The storage key and MIME type
are never in an API payload: checklists and catalog entries carry only `coverUpdatedAt` (ISO
timestamp or `null`), which is also the client's cache key. A copy of a checklist gets its own cover object (the storage
object is copied, never shared; if storage fails the copy is created without a cover). The
"By assignment" / "Free access" / "On the panel" label is computed by clients from `accessMode`
and `pinned`; it is not stored. Audit actions `checklist.cover_updated` and `checklist.cover_removed`.

PR 421 adds up to 6 extra pictures per checklist, shown to the employee during the pass. `POST
/checklists/:id/photos` (`checklistsCreate`, multipart `file` plus optional `caption`, at most 200
characters) takes the same image types, limits and signature check as the cover; a seventh picture is 409. PR 432
logs three timed steps per upload (received, stored, saved); the web client waits up to 180 s for a multipart upload.
`PATCH /checklists/:id/photos/:photoId` changes the caption, `PUT /checklists/:id/photos/order` with
`{ ids }` (every picture exactly once) sets the order, `DELETE /checklists/:id/photos/:photoId` removes one
(the object is deleted best-effort). `GET /checklists/:id/photos/:photoId/file` returns the bytes with the
cover's visibility (staff: any checklist of their organization; a learner: a published `free` checklist or one
assigned to them; anything else is 404) and the cover's headers (`ETag` is `updatedAt` in milliseconds). Checklist
payloads (staff and learner) carry `photos: [{ id, caption, order, updatedAt }]`; the storage key and MIME type
never leave the server. A copy of a checklist gets its own copy of every picture (best effort); organization
templates, like the cover, do not carry pictures. Audit actions `checklist.photo_added` and `checklist.photo_removed`.

PR 400: the browser never opens the storage. `GET /checklists/:id/cover/file` (same roles and visibility
as `GET /checklists/:id/cover`) and `GET /checklist-instances/:instanceId/items/:itemId/photo/file` (same
access rules and the same `checklist_evidence.accessed` audit entry as the signed-URL photo route) return
the image bytes read by the API: `Content-Type` of the stored image, `Cache-Control: private, no-cache`,
`X-Content-Type-Options: nosniff` and an `ETag` (cover: `coverUpdatedAt` in milliseconds; photo: the storage
key, which changes with every replaced photo); a matching `If-None-Match` is 304 without a body. A missing
object or an object over `MAX_BUFFERED_UPLOAD_SIZE_BYTES` is 404. The web client uses these routes and shows
the bytes through a `blob:` URL; the signed-URL routes stay for API clients and are not used by the page.

PR 406а: `DELETE /checklist-instances/:instanceId/items/:itemId/photo` removes the photo of a criterion while
the instance is open. Same roles and writability rules as `POST .../photo` (the executor, the assigned
observer of a session, privileged roles; another tenant's instance, a completed instance or a foreign user is
rejected like for an answer write). The answer itself stays; the four photo columns are cleared, the storage
object is deleted best-effort, the instance is recomputed (a required photo makes the criterion unanswered
again) and the updated instance is returned. A criterion without a photo is 404. Audit action
`checklist_evidence.removed` with the item id in the metadata. People who fill a sheet never see points on
answer buttons; points stay in results, reports, PDF and analytics.

PR 509: voice recordings of the comment of an answer (the server side; the screen is PR 510). Table `checklist_voice_notes`
(organization, check, criterion, place `answer | reviewer_comment | summary`, private storage key and type, length, size, author, date;
only `answer` is used now). `POST /checklist-instances/:instanceId/items/:itemId/voice-notes` is multipart: `file` and `durationMs`
(and an optional `replaceId`, the author's earlier recording to swap out in the same step). Accepted by content, not name: `audio/webm`,
`audio/ogg`, `audio/mp4` (the types browsers record; codec parameters are dropped), up to 4 MiB, 0.3 s to 2 minutes, at most 3 recordings
per comment (409 beyond that); other type or mismatching content 400. Since PR 510 a recording may come before the answer (a required explanation is what makes an answer wait): it only has to belong to a criterion of this very check (otherwise 404), and a recording of the answer's comment counts as the explanation, both when the answer is saved (`PATCH .../items/:itemId`) and when the check is finished. Writing follows `POST .../photo`
(the executor, the assigned observer of a session, privileged roles with reviewer access; a finished or expired check, another organization
or another session is rejected like for an answer write). `GET /checklist-instances/:instanceId/voice-notes` lists the recordings
(`id, itemId, place, durationMs, sizeBytes, createdBy, createdAt`, never the key); `GET .../voice-notes/:noteId/file` returns the bytes read
by the API (`Cache-Control: private, no-cache`, `nosniff`, `ETag`, 304 on a matching `If-None-Match`; no stored public link; the executor or a
reviewer, another employee 403); `DELETE .../voice-notes/:noteId` is for the author only and only while the check is open. Listening is not
logged; audit actions `checklist_voice_note.added` and `checklist_voice_note.removed`. The recordings of a result deleted by an administrator
are 404 like the rest of it (and come back with a restored result); the rows go with the check. The same four operations exist for a guest
under `/public/checklists/:token/passes/:instanceId/...` with the pass key (`POST .../items/:itemId/voice-notes` has its own per-address
limit, 40 per 15 minutes; the other three share the pass limit). The length and count limits are constants of the server for now; PR 511
turns them and the on/off switch into settings.

PR 512: recordings exist in three places, set by the optional multipart field `place` (`answer` by default, `reviewer_comment`, `summary`) and, for `summary`, `field` (`strengths | developmentAreas | nextSteps`); the list answers `field` too. `POST .../items/:itemId/voice-notes` accepts `answer` and `reviewer_comment` (a reviewer's comment is written by a role with `checklistReviewWrite` that passes the reviewer access check, and only while the check is `submitted`, otherwise `400`; an answer recording of a reviewer is not allowed, `404` for a role without review rights); the new `POST /checklist-instances/:instanceId/voice-notes` takes only `place = summary` with `field` and no criterion and is written by the session's observer like the closing texts. The limits (count, length) apply per comment: per criterion and place, or per closing text. `DELETE` picks the actor by the place of the recording (a reviewer's recording is deleted by its author while the check is `submitted`). A guest can only record the `answer` place (`400` otherwise). The session and self-check reports carry, per criterion, `voice: { answer, reviewer }` (`{ count, seconds }` or `null`) and, for a session, `feedbackVoice: { strengths, developmentAreas, nextSteps }`; the audio itself comes only from the voice-notes endpoints with the same read rule, so those who may open the report may hear it. The PDF shows the mark "есть звуковая запись, N сек." instead of audio, and the notes export of the analytics (Excel/CSV) has an extra column with the same mark.

PR 511: dictation and voice recording are settings. The organization (`GET`/`PATCH /organizations/:id/voice`, administrator) holds `{ dictationEnabled (default true), voiceNotesEnabled (default false), maxSeconds (5–120, default 120), perComment (1–3, default 3), version }`; `PATCH` must send the `version` it read and answers `409` when it is stale, otherwise the version grows by one; audit `organization.voice_policy_updated` with `before` and `after` when something changed. A checklist carries `dictationMode` and `voiceNotesMode` (`inherit | on | off`, default `inherit`) in the create and update bodies and answers; changing one to `on` while the organization has that mode off is `400`, and a mode that is already `on` can still be saved later. The effective result is "the organization allows AND the checklist did not say `off`". `GET /checklists/input-policy` gives the builder `{ dictationEnabled, voiceNotesEnabled, maxSeconds, perComment }`. `GET /checklist-instances/:instanceId/voice-settings` (and `GET /public/checklists/:token/passes/:instanceId/voice-settings` with the pass key) answers `{ dictation, voiceNotes, maxSeconds, perComment }`; a kiosk session may not ask and the screen then keeps the defaults (dictation on, recording off). The server enforces it on upload: recording off is `403`, a recording longer than `maxSeconds` is `400`, more than `perComment` per comment is `409` (checked before the file is stored and again at the final write). Recordings already made can still be listed, heard and deleted whatever the setting says.

PR 406б: `POST /checklist-instances/:instanceId/finish` is the explicit end of a self-filled sheet (an
instance without an observer session). The last answer no longer completes such an instance: it stays
`in_progress` until the executor (or a privileged role that can access the instance) calls finish. Allowed
only while the status is `assigned` or `in_progress` (otherwise 409 "already finished"); a session instance is
400 (it is completed through its session). When a required criterion is unanswered the answer is 409 with
`missingItemIds`. A sheet with `requiresReview` goes to `submitted` ("Send for review"), otherwise to
`completed` with the score, report settings and `completedAt` frozen as before. Another user is 403, another
tenant 404. Audit action `checklist_instance.finished`. Observer sessions keep the automatic rule.

Stage 28.7: the required place and site photo of the workplace rules also apply to a self-filled sheet.
`GET /checklist-instances/:instanceId/place` answers `{ policy: off|optional|required, requirePhoto, place }`
(the assigned observer of a session gets the photo rule alone); `POST` of the same path takes
`{ status: captured|denied|unavailable, latitude?, longitude?, accuracyMeters? }` from the executor of an open
check (409 when it is finished or capture is off; a captured place is kept). `finish` then answers 422 while the
required place or a required photo is missing. These places are shown on the check map.

PR 477: hand-over of a self-filled check to a colleague (a relay, one executor at a time; a session is
handed over by changing its observer). The executor of an instance is `ChecklistInstance.userId`, so the
hand-over moves that id; answers and photos stay on the instance.
- `GET /checklist-instances/:instanceId/transfer-candidates` returns `[{ id, firstName, lastName }]` (no email),
  at most 200, ordered by last name: active users of the organization who share a current department
  membership (`effectiveTo IS NULL`) with the current executor, never the executor. An executor without a
  department, a finished check, a session and a guest pass give `[]`.
- `POST /checklist-instances/:instanceId/transfer` with `{ toUserId, note?, expectedUpdatedAt? }` (strict; `note`
  trimmed, at most 500 characters; `expectedUpdatedAt` is the `updatedAt` of the instance the screen has seen).
  Answer `{ id, userId }` (the new executor). Allowed only while the status is `assigned` or `in_progress`
  (finished: 409). A session is 400, a guest pass is 400, handing to the executor is 400, a recipient who is not
  a colleague (other department, other organization, blocked or deleted) is 400. The move is a compare-and-set on
  executor, status and `updatedAt` inside one transaction with the event and the notification: when the check was
  changed in the meantime (a stale `expectedUpdatedAt` or a lost race) the answer is 409 and nothing moves.
  The same transaction writes a `ChecklistInstanceEvent` `transferred` (metadata `fromUserId`, `toUserId`, `note`),
  a `checklist_instance_transferred` notification for the new executor (data `{ instanceId }` only, link
  `/learn/checklists?open=<instanceId>`) and an outbox event `checklists.instance-transfer-notify`; the mail is
  rechecked at delivery (the check must still be open and with that recipient) and is a generic text in the
  recipient language, never a name, the note or the sheet title. Audit action `checklist_instance.transferred`
  with ids and `hasNote` only.
- `GET /checklist-instances/:instanceId/transfers` returns the hand-overs oldest first:
  `[{ id, at, note, from: { id, firstName, lastName } | null, to: ... | null }]`; the access rule is that of the
  events of the check (a learner only for their own check, a manager inside the team). The report of a filled
  check (PR 478) shows the same list.
- `GET /checklist-instances/transferred-from-me` returns the open checks the caller handed away,
  `[{ id, checklistId, title, status, transferredAt, toUser }]`, newest first, at most 100, each check once; the
  employee sees them as read-only "Handed over" rows, they cannot open or edit them.

**PR 478: the filled-in sheet of a self-filled check as a report with a PDF; it is the session report object
(PR 370) without a session and an observer, built by the same `buildSessionReport` and rendered by the same PDF
renderer, so scores, percentages and colours have one set of rules.
- `GET /checklist-instances/:id/report` answers the report: `sessionId: null`, `header.observer: null`, no
  planned period, `location` off, `feedback` null and `transfers: [{ id, at, note, from, to }]` (the hand-over
  history of PR 477, names only). Before the check is `completed` (assigned, in progress, submitted, expired) the
  report holds the answers, comments and photos but `summary: null` and no points, percentage, verdict or colour
  (the rule of PR 406а); after completion it is the session report. The executor sees points only when the sheet
  shows them to the employee (`showPointsToLearner`, not for a sheet without points); `admin`, `manager`,
  `instructor` and an observer see them in their area. A session instance is 400 (use the session report), a guest
  pass is 400, another organization or a deleted check is 404.
- `GET /checklist-instances/:id/report.pdf` is the same report as a PDF attachment (`Cache-Control: private,
  no-store`, file `checklist-<id>.pdf`), in the interface language of the downloader, with the photo, size and time
  limits of the session PDF (413 over 25 MB, 504 over 30 s). Audit action `checklist_instance.report_pdf_downloaded`
  with locale, bytes and photo counts only.
- The web "Preview" button opens the report with "Download PDF" and "Print" (`window.print`).
Answering a criterion refreshes the list in the background (`useAsyncData().refresh`): the screen is not replaced
by the loading state, so it neither blinks nor jumps to the start of the sheet.

Who may edit a checklist (PR 362в)** (same create/update routes): `allowEditByAll` (boolean; `false` by
default for a new checklist, `true` for every checklist that existed before). When it is `false`, only the
creator and an `admin` may `PATCH`/`DELETE` the checklist, upload or remove its cover, and create, change or
delete its criteria and groups; anyone else with `checklistsCreate` gets 403. Reading, assigning and
copying (the copy belongs to the copier and keeps the flag) stay open. Only the creator or an admin may
send `allowEditByAll` in an update.

**Strictness settings (PR 330)** (same checklist create/update routes): `allowFinishIncomplete`
(boolean, default `false`) -- when the instance's snapshot has it, `POST /checklist-sessions/:id/transition`
with `complete` first records every criterion that still has no answer as `answerState='skipped'`
(the same persisted row auto-skip writes, so scoring v1 leaves it out of numerator and denominator)
and recomputes the instance; the server never rejects a completion for unanswered criteria on any
checklist -- the strict behaviour is the client keeping Complete disabled. `forbidGalleryPhotos`
(boolean, default `false`) is a **client-side policy only**: the photo input uses the camera
(`capture`) and the server neither verifies nor enforces where a photo came from. Both are frozen
into `templateSnapshot` at assignment (an older snapshot reads as `false`, and the API response
takes them from the snapshot, never the live checklist), so editing a checklist affects only
sessions assigned afterwards.

**Item groups** (`GET/POST /checklists/:checklistId/groups`, `PATCH /checklist-item-groups/:id`,
`POST /checklist-item-groups/:id/copy`, `DELETE /checklist-item-groups/:id?items=delete|keep`,
`PUT /checklists/:checklistId/layout`): named, ordered `ChecklistItemGroup` rows a `ChecklistItem`
can optionally belong to via `groupId` (also added to `POST /checklists/:checklistId/items` and
`PATCH /checklist-items/:id`); assigning an item to a group belonging to a *different* checklist is
rejected (404). Copy duplicates the group and every one of its (non-deleted) items in one
transaction, appended at the end of the same checklist's ordering -- the copy is fully independent
of the original from that point on. All routes need `checklistsCreate` and edit rights on the
checklist (`assertCanEdit`).

PR 402 delete: the group row is removed (groups have no `deletedAt`; sessions hold their own
snapshot, so started and finished sessions do not change). `items=delete` (default in the UI) soft
deletes the group's criteria, `items=keep` leaves them without a group (`groupId` is a `SetNull`
foreign key). Response `{ deletedItems, keptItems }`; audit action `checklist.group_deleted`.
Another organization's group is 404.

PR 402 layout: `PUT /checklists/:checklistId/layout` with `{ groups: [{ id, itemIds[] }],
ungroupedItemIds[] }` stores a whole drag-and-drop result in one transaction: group `order` = index,
criterion `order` counts across the groups in order and then the ungrouped ones, each criterion gets
its new `groupId`. Duplicate ids or ids of another checklist/organization are 400; a set that does
not equal the checklist's live groups and criteria (somebody changed it meanwhile) is 409 and
nothing is written. Response `{ groups, items }`.

**Templates** (`GET /checklist-templates?locale=`, `POST /checklists/from-template` with
`{ templateKey, locale }`; both `checklistsCreate`): a small set of built-in starter sheets kept in
code. `locale` is `ru`, `en`, `kk` or `zh`; anything else gets English. Creation is one transaction
that yields an independent draft (settings, groups, criteria; context fields get fresh ids) and
audit event `checklist.created_from_template`; an unknown `templateKey` is 404.

**Organization templates and deleted results (PR 367).** `checklist_templates` rows are frozen copies
of a checklist (settings, groups, criteria in `payload`) saved by an administrator:
`POST /checklist-org-templates { sourceChecklistId, title?, description? }` (admin, at most 100 per
organization), `PATCH /checklist-org-templates/:id { title?, description? }` (admin),
`DELETE /checklist-org-templates/:id` (admin, soft), `GET /checklist-org-templates` and
`POST /checklists/from-org-template { templateId }` (`checklistsCreate`; the draft is built in one
transaction, a scale deleted since is dropped from the criterion). Audit: `checklist_template.created`,
`.updated`, `.deleted`, `checklist.created_from_org_template`. Another tenant's id is 404.
`DELETE /checklist-instances/:id/result { reason }` (admin; reason 3-500 characters) soft-deletes a
`completed` instance and its session with the same `deletedAt`, stores `resultDeleteReason` and
`resultDeletedBy`, and audits `checklist_result.deleted`; every read, report, export and analytics
query already filters `deletedAt: null`. A non-completed result is 409, an unknown or foreign id 404.
`GET /checklist-instances/deleted-results` lists them (reason, `restorableUntil`);
`POST /checklist-instances/:id/result/restore` (admin) restores within 30 days (409 after) and audits
`checklist_result.restored`. A session cancelled the ordinary way has no `resultDeleteReason` and is
never restorable here.

Snapshot integration: `contextFields`/`defaultLocationCapturePolicy`/`preSessionVisibility` are
resolved into `ChecklistInstance.templateSnapshot` at assignment time exactly like `scaleLevels`
(PR 293's pattern) -- a later edit to the live checklist can never retroactively change what an
already-assigned instance's snapshot says. `CHECKLIST_SNAPSHOT_VERSION` is **not** bumped: these
are added as strictly optional fields on the runtime type, so a pre-PR-296 snapshot (which never
had them) still parses as valid. PR 347 additionally freezes `itemGroups: [{id, checklistId,
title, order}]` and each item's `groupId` for the conduct overview. Both single and bulk
assignment capture this metadata; session creation/repeat use the same assignment path. Renaming,
reordering or deleting live groups does not change an existing assignment's group labels/order
or membership. These fields are optional additions to snapshot version 1, without a migration or
rewrite of stored snapshots. A stored snapshot without group metadata returns `itemGroups: []`
and renders its criteria under “Other criteria”; the reader never fills historical groups from
today's live checklist. A null pre-snapshot assignment retains its existing live-template fallback.
Grouping does not change scoring or completion validation.

## Local observation-sheet preview (PR 374)

The builder's existing Preview action opens a full-screen native modal from the current local
sheet settings. It renders sample employee/department labels, ordered general-information inputs,
numbered groups and criteria, named scale radios (points alongside the label), photo controls and
optional structured feedback. General-information fields, criterion headings and feedback inputs
are shared with the observer conduct screen; this does not create a session or a new route.

Opening, answering, attaching a photo, resetting and closing the preview issue **no API requests**.
Photo validation runs locally with the existing MIME/size limits; the selected file stays in the
browser and is never uploaded. Reset and close discard every simulated answer, file selection,
context value and feedback field. Escape closes the preview, Tab stays within it, and focus returns
to the Preview action. A sheet without criteria cannot be previewed.

The weighted `computePreviewResult` calculation retains its existing default semantics. The page
opts into answered-only percentages: an explicit No is an answered zero, permitted skips are
excluded, and remaining unanswered criteria keep the result incomplete. Required photo evidence,
required context and enabled required feedback also keep the preview incomplete until supplied.
The preview is a simulation; persisted session scoring, lifecycle, scope and RBAC are unchanged.
