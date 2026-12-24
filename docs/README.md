# Документация LMS

Этот файл — единственная current карта документации репозитория. Он определяет, что читать, чему доверять и куда помещать новый документ, не дублируя volatile facts из code/runtime/platform state.

## Как читать

1. Начните с `AGENTS.md` для repository workflow.
2. Определите canonical owner нужного факта по таблице ниже.
3. Читайте только task-relevant current docs.
4. Current implementation fact перепроверяйте по owner-source перед изменением.
5. Evidence/archive не являются authority текущего поведения.

## Canonical owners

| Информация | Canonical owner |
| --- | --- |
| DB entities/enums | `apps/api/prisma/schema.prisma` |
| Допустимый role set | Prisma role enum + shared role constants/types |
| Permissions/RBAC | `apps/api/src/modules/auth/roles.ts` + guards/access policies |
| HTTP API surface | runtime OpenAPI + controllers |
| Nest module wiring | `apps/api/src/app.module.ts` |
| Product/MVP scope | `docs/product/` |
| Architecture rationale | `docs/architecture/adr/` |
| Architecture boundaries | `docs/architecture/ARCHITECTURE_MODULE_BOUNDARIES.md` |
| Behaviour semantics/invariants | `docs/contracts/` |
| Operations | `docs/runbooks/` |
| Repository readiness semantics | `docs/quality/` + exact-SHA CI/CodeQL evidence |
| Active implementation work | GitHub Issues/Project |
| Owner/business decisions | `docs/status/OPEN_DECISIONS.md` |
| UI design reference | prototypes + manifest v2 |
| Live environment/platform state | fresh read-back + dated evidence |
| Historical knowledge | `docs/archive/` / evidence snapshots; not current authority |

If Markdown contradicts an implementation owner-source, the owner-source wins for the implementation fact. Product/architecture decisions do not change automatically; first distinguish factual drift from an intentional decision change.

## Purpose and lifecycle

Purpose and lifecycle are independent.

**Purpose:** decision/explanation; contract/reference; runbook/how-to; tutorial/onboarding only when needed.

**Lifecycle:** `DRAFT` → `CURRENT` → `SUPERSEDED` → archive; evidence is an immutable observed snapshot. A superseded/current stub may remain only to redirect old navigation and must say it is not authority.

## Current taxonomy

```text
docs/
├── product/
├── architecture/
│   └── adr/
├── contracts/
├── runbooks/
├── quality/
├── generated/
├── status/
├── evidence/
├── archive/
├── _meta/
└── lms-ui-prototypes-complete/
```

Root `docs/` is not a writable backlog. Old trackers and the frozen development ledger are historical. The DOC-07 temporary path map was closed on DOC-12 and is preserved only as migration evidence in `docs/archive/remediation/`.

`docs/_meta/active-work-migration.json` is DOC-08 provenance linking retired tracker items to their disposition; it is not a writable backlog. `docs/_meta/ownership.json` is DOC-10 CI impact configuration, not an implementation source of truth.

## Current entry points

- MVP/product scope: [`product/MVP_SCOPE_LOCK.md`](./product/MVP_SCOPE_LOCK.md)
- API semantics: [`contracts/API_CONTRACTS.md`](./contracts/API_CONTRACTS.md) (index of the sections by area, in [`contracts/api/`](./contracts/api/))
- short contract of every API area (states, rules, errors, rights): [`contracts/areas/README.md`](./contracts/areas/README.md)
- passport of every API module (map area, contract, glossary term, observability): [`contracts/MODULE_PASSPORT.md`](./contracts/MODULE_PASSPORT.md)
- RBAC semantics: [`contracts/API_RBAC_MATRIX.md`](./contracts/API_RBAC_MATRIX.md)
- checklist module rights, owner's reference table (22 actions × 5 roles; pinned to the code by a test): [`product/future/CHECKLIST_ROLE_PERMISSIONS_TABLE.md`](./product/future/CHECKLIST_ROLE_PERMISSIONS_TABLE.md)
- longread automated acceptance and owner verification: [`quality/LONGREAD_ACCEPTANCE.md`](./quality/LONGREAD_ACCEPTANCE.md)
- documentation acceptance (what was checked and when): [`quality/DOCS_ACCEPTANCE.md`](./quality/DOCS_ACCEPTANCE.md)
- plans of work: see [Plans](#plans) below
- test description and result events prepared for a future SCORM/xAPI export (nothing is exported yet): [`contracts/ASSESSMENT_EXPORT_MAPPING.md`](./contracts/ASSESSMENT_EXPORT_MAPPING.md)
- map of data-model areas, relations and lifecycle (no field lists; every Prisma model must be named there, checked by CI): [`contracts/DOMAIN_MODEL_MAP.md`](./contracts/DOMAIN_MODEL_MAP.md); architecture decisions about longreads, placements and AI: [`architecture/adr/`](./architecture/adr/)
- longread description prepared for a future SCORM/xAPI package (nothing is exported yet): [`contracts/LONGREAD_PACKAGE_MODEL.md`](./contracts/LONGREAD_PACKAGE_MODEL.md)
- longread content prepared for a future Knowledge base article (nothing is moved yet): [`contracts/LONGREAD_ARTICLE_FORMAT.md`](./contracts/LONGREAD_ARTICLE_FORMAT.md)
- terminology conflicts: [`contracts/GLOSSARY.md`](./contracts/GLOSSARY.md)
- architecture boundaries/decisions: [`architecture/ARCHITECTURE_MODULE_BOUNDARIES.md`](./architecture/ARCHITECTURE_MODULE_BOUNDARIES.md), [`architecture/adr/`](./architecture/adr/)
- local/operational procedures: [`runbooks/`](./runbooks/)
- release/pilot: [`runbooks/RELEASE_GATE.md`](./runbooks/RELEASE_GATE.md), [`runbooks/PILOT_CHECKLIST.md`](./runbooks/PILOT_CHECKLIST.md)
- readiness/security semantics: [`quality/READINESS_AND_SECURITY_GATES.md`](./quality/READINESS_AND_SECURITY_GATES.md)
- CI speed-up analysis and measurements (2026-11-06): [`quality/CI_SPEEDUP_ANALYSIS_2026-11-06.md`](./quality/CI_SPEEDUP_ANALYSIS_2026-11-06.md)
- owner/business decisions: [`status/OPEN_DECISIONS.md`](./status/OPEN_DECISIONS.md)
- generated current inventories: [`generated/`](./generated/)
- UI prototype governance: [`lms-ui-prototypes-complete/README.md`](./lms-ui-prototypes-complete/README.md), [`lms-ui-prototypes-complete/manifest.json`](./lms-ui-prototypes-complete/manifest.json)
- evidence index: [`evidence/README.md`](./evidence/README.md)
- historical/archive map: [`archive/README.md`](./archive/README.md)

The completed documentation-remediation plan and transitional source-of-truth index remain only as superseded redirect stubs/history; they are not current entry points.

## Plans

Open plans (nothing here is a writable backlog; work items live in GitHub Issues/Project):

- documentation plan for all modules (stage 21, PR 603–608): [`DOCUMENTATION_PLAN.md`](./archive/completed-plans/DOCUMENTATION_PLAN.md) (archived)
- quality and security checks plan (stage 22, PR 609–616): [`product/future/APP_QUALITY_PLAN.md`](./product/future/APP_QUALITY_PLAN.md)
- single mockup reference «Управление обучением», stage 26, PR 643–646 (archive of old references, snapshots, specification, scenarios; PR 643 done, the index of references is `apps/e2e/mockup-reference/INDEX.md`): [`product/future/ADMIN_MOCKUP_PLAN.md`](./product/future/ADMIN_MOCKUP_PLAN.md)
- stage 28, bring the app to the reference (all roles, modules, dialogs, theme modes): [`product/future/ADMIN_PARITY_PLAN.md`](./product/future/ADMIN_PARITY_PLAN.md); acceptance table of the automatic comparison: [`PARITY_REPORT.md`](../apps/e2e/parity-tests/PARITY_REPORT.md)
- stage 28, part B (steps 28.17–28.29 without the removed 28.16, 28.18, 28.23–28.26), review of the V9 plan against the repository: [`product/future/V9_REVIEW.md`](./product/future/V9_REVIEW.md)
- stage 28, code health measurement of 2026-12-23 (per-file table next to it): [`product/future/CODE_HEALTH_2026-12-23.md`](./product/future/CODE_HEALTH_2026-12-23.md)
- test editor rework plan (stage 23, PR 619–624): [`ASSESSMENTS_EDITOR_REWORK_PLAN.md`](./archive/completed-plans/ASSESSMENTS_EDITOR_REWORK_PLAN.md) (archived)
- sign-in pages and appearance rework plan (PR 617): [`LOGIN_PAGES_PLAN.md`](./archive/completed-plans/LOGIN_PAGES_PLAN.md) (archived)
- owner's open verification list: [`product/future/OWNER_CHECKS.md`](./product/future/OWNER_CHECKS.md)
- release readiness checklist and code-quality note (nothing implemented): [`product/future/RELEASE_READINESS_CHECKLIST.md`](./product/future/RELEASE_READINESS_CHECKLIST.md)

Done plans (history, not authority; all in [`archive/completed-plans/`](./archive/completed-plans/README.md)):

- user accounts, stage 13, PR 487–507 and acceptance 498 (PR 503.1 WhatsApp and 503.2 SMS wait for the owner's keys): [`USER_ONBOARDING_AND_ACCOUNTS_PLAN.md`](./archive/completed-plans/USER_ONBOARDING_AND_ACCOUNTS_PLAN.md)
- app improvements, stage 14, PR 508–521 and later items: [`APP_IMPROVEMENTS_PLAN.md`](./archive/completed-plans/APP_IMPROVEMENTS_PLAN.md)
- assessments module, stage 15, PR 522–544 and 571, acceptance 536: [`ASSESSMENTS_MODULE_PLAN.md`](./archive/completed-plans/ASSESSMENTS_MODULE_PLAN.md), [`ASSESSMENTS_ACCEPTANCE.md`](./archive/completed-plans/ASSESSMENTS_ACCEPTANCE.md)
- standalone longread, stage 16, PR 546–602: [`LONGREAD_STANDALONE_PLAN.md`](./archive/completed-plans/LONGREAD_STANDALONE_PLAN.md), acceptance of PR 546–553: [`LONGREAD_STANDALONE_ACCEPTANCE.md`](./archive/completed-plans/LONGREAD_STANDALONE_ACCEPTANCE.md)
- visual refresh, stage 17, PR 565–570: [`VISUAL_REFRESH_PLAN.md`](./archive/completed-plans/VISUAL_REFRESH_PLAN.md); the visual rules, rewritten under the reference artifact in stage 28.1: [`product/future/VISUAL_RULES.md`](./product/future/VISUAL_RULES.md)
- folders, theme and scale editor, stage 18, PR 575–579: [`UI_FOLDERS_THEME_SCALES_PLAN.md`](./archive/completed-plans/UI_FOLDERS_THEME_SCALES_PLAN.md)
- longread module as in the mockup, stage 25, PR 633–642 (reference screenshots and the mockup source in `apps/e2e/mockup-reference/archive/longread-editor/`): [`archive/completed-plans/LONGREAD_MOCKUP_PLAN.md`](./archive/completed-plans/LONGREAD_MOCKUP_PLAN.md) (archived)
- closing the tests module, stage 24, PR 626–632 (old mockup rules and snapshots are in `apps/e2e/mockup-reference/archive/`): [`ASSESSMENTS_CLOSEOUT_PLAN.md`](./archive/completed-plans/ASSESSMENTS_CLOSEOUT_PLAN.md)
- assessments completion, stage 20, PR 583–584: [`ASSESSMENTS_COMPLETION_PLAN.md`](./archive/completed-plans/ASSESSMENTS_COMPLETION_PLAN.md)
- longread lesson type, PR 381–392: [`LONGREAD_LESSON_TYPE_PLAN.md`](./archive/completed-plans/LONGREAD_LESSON_TYPE_PLAN.md)

## Active work and decisions

Implementation work has one writable owner: GitHub Issues/Project. New work items use `.github/ISSUE_TEMPLATE/work-item.md`. `docs/status/OPEN_DECISIONS.md` is the only writable Markdown register for owner/business decisions; implementation gaps and live infrastructure state do not belong there as status trackers.

## Generated docs and volatile facts

Do not hand-maintain inventories that are reliably derivable from code/runtime. `docs/generated/` contains derived views and remains CI-enforced through deterministic generation + clean diff.

Live GitHub/deployment/environment facts must be checked when used. Required check names, provider state, deployment state and similar values belong in dated evidence if they need to be recorded.

## Prototype governance

Prototype `designStatus`, implementation state and parity are independent. `designStatus: approved` is design approval only. Unverified implementation/parity remains `unknown`; `implemented` requires `productionRoute`, and `aligned` requires comparison date + SHA. Manifest integrity runs inside documentation consistency CI.

## Documentation review and CI

Review docs in the same PR when public behavior/API/schema/RBAC/config/operations/architecture/user workflow changes. Internal refactors do not require fake Markdown churn.

`docs/_meta/ownership.json` drives fail-closed DOC-10 impact review. `pnpm docs:consistency:test` is the aggregate documentation chain and includes final integrity, prototype governance, impact enforcement and generated drift checks.

## AI route

```text
AGENTS.md → docs/README.md → 1–3 task-specific sources → canonical owner-source
```

Do not read all docs by default. Open archive/evidence only for history or specific verification evidence.
