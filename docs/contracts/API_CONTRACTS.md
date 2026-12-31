# API Contracts

> **Статус:** `CURRENT` human semantics / invariants.
>
> **API surface authority:** runtime OpenAPI + controllers. This file is not a complete route inventory.

## Current API authority

- Base path: `/api/v1`.
- Runtime OpenAPI JSON: `/api/v1/api-json`.
- Swagger UI: `/api/v1/docs`.
- Legacy `/api/v1/openapi` is deprecated and is not current authority.
- Generated API navigation: [`../generated/API_INDEX.md`](../generated/API_INDEX.md).

For a concrete endpoint, verify current runtime OpenAPI/controller metadata. Do not add a manually maintained route list here.

## Contracts by area

The contracts live in one file per area in [`api/`](./api/). Every section title below is the title of the same section in its file, so a link to the old place, `API_CONTRACTS.md#<title>`, still opens this index at that title and one click leads to the text.

**[Core API rules](./api/core.md)** — Authentication and sessions, tenant and authorization semantics, errors and list queries.

**[Organization structure](./api/organization.md)** — Organization import and history, external references (HRIS/SCIM).

**[Checklists: settings and sessions](./api/checklist-sessions.md)** — Workplace-training settings, session lifecycle, criteria and scoring, reminders, session admin API, employee-list import, summary export.

**[Checklists: observation sheets](./api/checklist-sheets.md)** — Evaluation scales, feedback section and answer sets, description and author text, the observation-sheet builder and its preview.

**[Checklists: observers and employee view](./api/checklist-observers.md)** — Observer conduct screen, employee view and feedback visibility, observer reassignment, change notifications, deactivation notices, observer selection.

**[Checklists: analytics and reports](./api/checklist-analytics.md)** — Manager analytics, admin session report and auditable score recalculation.

**[Checklists: reliability, privacy and audits](./api/checklist-reliability.md)** — Concurrency and idempotency, timezone, privacy and retention, routing and anomaly audits, end-to-end checks.

**[Longreads](./api/longreads.md)** — Lesson type and entity, publishing and versions, blocks, reader, collaboration, progress, files, exchange, AI layer, templates, offline chapters.

**[Assessments (tests)](./api/assessments.md)** — Placements, assignments, question types and grading, analytics and exports, survey mode, folders.

**[Reports and analytics](./api/reports.md)** — Course and user analytics.

**[Administrator tools](./api/admin.md)** — Changelog for administrators, confirmation of identity, personal data and temporary access.

## Sections

### Core API rules

#### Authentication/session semantics

[`api/core.md`](./api/core.md#authenticationsession-semantics)

#### Tenant and authorization semantics

[`api/core.md`](./api/core.md#tenant-and-authorization-semantics)

#### Error contract

[`api/core.md`](./api/core.md#error-contract)

#### List-query evolution

[`api/core.md`](./api/core.md#list-query-evolution)

#### My courses (portal)

[`api/core.md`](./api/core.md#my-courses-portal)

### Organization structure

#### Organization structure import and history

[`api/organization.md`](./api/organization.md#organization-structure-import-and-history)

#### Organization external references (HRIS/SCIM readiness)

[`api/organization.md`](./api/organization.md#organization-external-references-hrisscim-readiness)

#### Start-page backgrounds (PR 617)

[`api/organization.md`](./api/organization.md#start-page-backgrounds-pr-617)

### Checklists: settings and sessions

#### Checklist workplace-training settings

[`api/checklist-sessions.md`](./api/checklist-sessions.md#checklist-workplace-training-settings)

#### Checklist sessions (workplace-training lifecycle)

[`api/checklist-sessions.md`](./api/checklist-sessions.md#checklist-sessions-workplace-training-lifecycle)

#### Checklist criteria, skip, scoring v1, and geolocation capture (PR 290)

[`api/checklist-sessions.md`](./api/checklist-sessions.md#checklist-criteria-skip-scoring-v1-and-geolocation-capture-pr-290)

#### Checklist session reminders (PR 291)

[`api/checklist-sessions.md`](./api/checklist-sessions.md#checklist-session-reminders-pr-291)

#### Checklist session admin API (PR 292)

[`api/checklist-sessions.md`](./api/checklist-sessions.md#checklist-session-admin-api-pr-292)

#### Employee-list session import (PR 364)

[`api/checklist-sessions.md`](./api/checklist-sessions.md#employee-list-session-import-pr-364)

#### Session summary export (PR 373)

[`api/checklist-sessions.md`](./api/checklist-sessions.md#session-summary-export-pr-373)

### Checklists: observation sheets

#### Checklist evaluation scales (PR 293)

[`api/checklist-sheets.md`](./api/checklist-sheets.md#checklist-evaluation-scales-pr-293)

#### Checklist feedback section and answer sets (PR 405)

[`api/checklist-sheets.md`](./api/checklist-sheets.md#checklist-feedback-section-and-answer-sets-pr-405)

#### Checklist description formatting (PR 420)

[`api/checklist-sheets.md`](./api/checklist-sheets.md#checklist-description-formatting-pr-420)

#### Checklist author text fields (PR 427)

[`api/checklist-sheets.md`](./api/checklist-sheets.md#checklist-author-text-fields-pr-427)

#### Checklist observation-sheet builder (PR 296)

[`api/checklist-sheets.md`](./api/checklist-sheets.md#checklist-observation-sheet-builder-pr-296)

#### Local observation-sheet preview (PR 374)

[`api/checklist-sheets.md`](./api/checklist-sheets.md#local-observation-sheet-preview-pr-374)

### Checklists: observers and employee view

#### Observer conduct screen and structured feedback (PR 297)

[`api/checklist-observers.md`](./api/checklist-observers.md#observer-conduct-screen-and-structured-feedback-pr-297)

#### Employee training-session view and feedbackVisibility enforcement (PR 298)

[`api/checklist-observers.md`](./api/checklist-observers.md#employee-training-session-view-and-feedbackvisibility-enforcement-pr-298)

### Checklists: analytics and reports

#### Manager checklist analytics (PR 299)

[`api/checklist-analytics.md`](./api/checklist-analytics.md#manager-checklist-analytics-pr-299)

#### Admin session report and auditable score recalculation (PR 300)

[`api/checklist-analytics.md`](./api/checklist-analytics.md#admin-session-report-and-auditable-score-recalculation-pr-300)

### Checklists: reliability, privacy and audits

#### Checklist session concurrency and idempotency (PR 301)

[`api/checklist-reliability.md`](./api/checklist-reliability.md#checklist-session-concurrency-and-idempotency-pr-301)

### Checklists: observers and employee view

#### Observer unavailable / reassignment (PR 302)

[`api/checklist-observers.md`](./api/checklist-observers.md#observer-unavailable--reassignment-pr-302)

### Checklists: reliability, privacy and audits

#### Timezone contract (PR 303)

[`api/checklist-reliability.md`](./api/checklist-reliability.md#timezone-contract-pr-303)

#### Privacy, retention, audit (PR 304)

[`api/checklist-reliability.md`](./api/checklist-reliability.md#privacy-retention-audit-pr-304)

#### Progressive disclosure and routing contract audit (PR 305)

[`api/checklist-reliability.md`](./api/checklist-reliability.md#progressive-disclosure-and-routing-contract-audit-pr-305)

#### Anomaly matrix audit (PR 306)

[`api/checklist-reliability.md`](./api/checklist-reliability.md#anomaly-matrix-audit-pr-306)

#### Anomaly matrix follow-up (PR 306-followup)

[`api/checklist-reliability.md`](./api/checklist-reliability.md#anomaly-matrix-follow-up-pr-306-followup)

#### E2E, security, accessibility, visual regression (PR 307)

[`api/checklist-reliability.md`](./api/checklist-reliability.md#e2e-security-accessibility-visual-regression-pr-307)

### Checklists: observers and employee view

#### Checklist session change notifications (PR 345)

[`api/checklist-observers.md`](./api/checklist-observers.md#checklist-session-change-notifications-pr-345)

#### Observer deactivation notices (PR 346)

[`api/checklist-observers.md`](./api/checklist-observers.md#observer-deactivation-notices-pr-346)

#### Configurable observer selection (PR 351)

[`api/checklist-observers.md`](./api/checklist-observers.md#configurable-observer-selection-pr-351)

### Longreads

#### Longread lessons: model, draft API and organization flag (PR 381)

[`api/longreads.md`](./api/longreads.md#longread-lessons-model-draft-api-and-organization-flag-pr-381)

#### Longread publishing and immutable versions (PR 382)

[`api/longreads.md`](./api/longreads.md#longread-publishing-and-immutable-versions-pr-382)

#### Longread composite blocks (PR 384)

[`api/longreads.md`](./api/longreads.md#longread-composite-blocks-pr-384)

#### Longread as an entity: routes by longread id (PR 547)

[`api/longreads.md`](./api/longreads.md#longread-as-an-entity-routes-by-longread-id-pr-547)

#### Longread collaboration (PR 600)

[`api/longreads.md`](./api/longreads.md#longread-collaboration-pr-600)

#### Longread progress by place (PR 548)

[`api/longreads.md`](./api/longreads.md#longread-progress-by-place-pr-548)

#### Longread files and exercises without a course (PR 549)

[`api/longreads.md`](./api/longreads.md#longread-files-and-exercises-without-a-course-pr-549)

#### Picture library and picture bytes (stage 28.11)

[`api/longreads.md`](./api/longreads.md#picture-library-and-picture-bytes-stage-2811)

#### Longread list and folders (PR 550)

[`api/longreads.md`](./api/longreads.md#longread-list-and-folders-pr-550)

#### Longread list, creation outside a course (PR 551)

[`api/longreads.md`](./api/longreads.md#longread-list-creation-outside-a-course-pr-551)

#### Longread assignment, link and my materials (PR 552)

[`api/longreads.md`](./api/longreads.md#longread-assignment-link-and-my-materials-pr-552)

#### Lesson after a mistake (stage 28.11)

[`api/longreads.md`](./api/longreads.md#lesson-after-a-mistake-stage-2811)

#### Longread assignment rules and catalog (PR 595)

[`api/longreads.md`](./api/longreads.md#longread-assignment-rules-and-catalog-pr-595)

#### Longread analytics (PR 553)

[`api/longreads.md`](./api/longreads.md#longread-analytics-pr-553)

#### Longread visual blocks and link preview (PR 556)

[`api/longreads.md`](./api/longreads.md#longread-visual-blocks-and-link-preview-pr-556)

#### Charts, diagrams, cards, 360° photo and illustrations (stage 28.11)

[`api/longreads.md`](./api/longreads.md#charts-diagrams-cards-360-photo-and-illustrations-stage-2811)

#### Longread showing blocks (PR 594)

[`api/longreads.md`](./api/longreads.md#longread-showing-blocks-pr-594)

#### Longread animation block (PR 590)

[`api/longreads.md`](./api/longreads.md#longread-animation-block-pr-590)

#### AI layer (PR 560, PR 599)

[`api/longreads.md`](./api/longreads.md#ai-layer-pr-560-pr-599)

#### Look of a longread (PR 557)

[`api/longreads.md`](./api/longreads.md#look-of-a-longread-pr-557)

#### Continue button look and grading by a test (PR 555)

[`api/longreads.md`](./api/longreads.md#continue-button-look-and-grading-by-a-test-pr-555)

#### Package settings of a longread (PR 561)

[`api/longreads.md`](./api/longreads.md#package-settings-of-a-longread-pr-561)

#### Longread exchange between organizations (PR 559)

[`api/longreads.md`](./api/longreads.md#longread-exchange-between-organizations-pr-559)

#### Longread reader marks and deleting a longread (PR 593)

[`api/longreads.md`](./api/longreads.md#longread-reader-marks-and-deleting-a-longread-pr-593)

#### Longread learner reader and author preview (PR 385)

[`api/longreads.md`](./api/longreads.md#longread-learner-reader-and-author-preview-pr-385)

#### Longread language versions (PR 596)

[`api/longreads.md`](./api/longreads.md#longread-language-versions-pr-596)

#### Longread images, covers and attachments (PR 386)

[`api/longreads.md`](./api/longreads.md#longread-images-covers-and-attachments-pr-386)

#### Longread audio, video and approved embeds (PR 387)

[`api/longreads.md`](./api/longreads.md#longread-audio-video-and-approved-embeds-pr-387)

#### Longread exercises and versioned final results (PR 389)

[`api/longreads.md`](./api/longreads.md#longread-exercises-and-versioned-final-results-pr-389)

#### Longread Continue and server chapter progress (PR 390)

[`api/longreads.md`](./api/longreads.md#longread-continue-and-server-chapter-progress-pr-390)

#### Longread interactions and chapter feedback (PR 597)

[`api/longreads.md`](./api/longreads.md#longread-interactions-and-chapter-feedback-pr-597)

#### Longread reactions

[`api/longreads.md`](./api/longreads.md#longread-reactions)

#### Longread block comments

[`api/longreads.md`](./api/longreads.md#longread-block-comments)

#### Saved longread blocks

[`api/longreads.md`](./api/longreads.md#saved-longread-blocks)

#### Planned publishing

[`api/longreads.md`](./api/longreads.md#planned-publishing)

#### Certificate of a standalone longread

[`api/longreads.md`](./api/longreads.md#certificate-of-a-standalone-longread)

#### Longread templates (PR 598)

[`api/longreads.md`](./api/longreads.md#longread-templates-pr-598)

#### Offline longread chapters (PR 602)

[`api/longreads.md`](./api/longreads.md#offline-longread-chapters-pr-602)

#### Library tabs, archive and copy (PR 637)

[`api/longreads.md`](./api/longreads.md#library-tabs-archive-and-copy-pr-637)

### Assessments (tests)

#### Assessment placements (PR 522)

[`api/assessments.md`](./api/assessments.md#assessment-placements-pr-522)

#### Assessment analytics (PR 533)

[`api/assessments.md`](./api/assessments.md#assessment-analytics-pr-533)

#### Survey mode of a test (PR 540)

[`api/assessments.md`](./api/assessments.md#survey-mode-of-a-test-pr-540)

#### Assessment analytics exports (PR 534)

[`api/assessments.md`](./api/assessments.md#assessment-analytics-exports-pr-534)

#### Standalone assessment assignments (PR 523)

[`api/assessments.md`](./api/assessments.md#standalone-assessment-assignments-pr-523)

#### Assessment question types and server grading (PR 388)

[`api/assessments.md`](./api/assessments.md#assessment-question-types-and-server-grading-pr-388)

#### Assessment folders (PR 524)

[`api/assessments.md`](./api/assessments.md#assessment-folders-pr-524)

#### Test limits, topics and new question types (stage 28.11)

[`api/assessments.md`](./api/assessments.md#test-limits-topics-and-new-question-types-stage-2811)

### Reports and analytics

#### Course and user analytics (PR 473)

[`api/reports.md`](./api/reports.md#course-and-user-analytics-pr-473)

### Administrator tools

#### Changelog for administrators (PR 603)

[`api/admin.md`](./api/admin.md#changelog-for-administrators-pr-603)

#### Confirmation of identity, personal data and temporary access (plan 28.17)

[`api/admin.md`](./api/admin.md#confirmation-of-identity-personal-data-and-temporary-access-plan-2817)

## Product scope vs implementation

Implementation existence does not determine MVP disposition. Product boundaries live in [`../product/MVP_SCOPE_LOCK.md`](../product/MVP_SCOPE_LOCK.md); unresolved owner/business decisions live in [`../status/OPEN_DECISIONS.md`](../status/OPEN_DECISIONS.md).

Do not use retired mixed trackers as a current source for implementation or scope.

## Live/deployment statements

Production provider/deployment/protection state is live evidence, not API contract. Dated evidence explains what was observed at a specific time/SHA/environment and must not be promoted to permanent current truth.

## Contract change rules

- Public path/request/response changes require runtime OpenAPI/tests/client/docs review in the same logical PR.
- New request bodies use the repository's current runtime validation approach.
- Database-backed contract changes follow Prisma/migration compatibility rules.
- Authorization changes update policy/guard tests and human RBAC semantics.
- Never manually copy the complete runtime route surface into this file.

## Related docs

- [`../README.md`](../README.md)
- [`API_RBAC_MATRIX.md`](./API_RBAC_MATRIX.md)
- [`AUTH_SESSION_STORE_DESIGN.md`](./AUTH_SESSION_STORE_DESIGN.md)
- [`../product/MVP_SCOPE_LOCK.md`](../product/MVP_SCOPE_LOCK.md)
- [`../runbooks/RELEASE_GATE.md`](../runbooks/RELEASE_GATE.md)
- [`api/`](./api/) — contracts by area
- [`areas/README.md`](./areas/README.md) — short contract of every API area: states, rules, errors, rights
