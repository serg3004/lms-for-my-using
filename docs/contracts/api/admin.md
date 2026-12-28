# Administrator tools

> **Статус:** `CURRENT` human semantics / invariants of one area of the API. The index with every section title is [`../API_CONTRACTS.md`](../API_CONTRACTS.md); the API surface authority is the runtime OpenAPI plus controllers, as stated there.

Changelog for administrators.

## Changelog for administrators (PR 603)

- `GET /changelog` (staff: administrator, manager, instructor, mentor; role policy `changelogRead`) returns `{ items }`: the entries of `CHANGELOG.md`, newest first, each as `{ pr, section, title, texts: { ru, en, kk, zh } }`. `section` is `Added`, `Changed`, `Fixed` or `Security`; `pr` is the pull request number or range as written in the file. The server returns all four languages and the page "What's new" (`/admin/whats-new`) shows the language of the interface; an unknown language falls back to Russian.
- The file is part of the API image (`COPY CHANGELOG.md` in `apps/api/Dockerfile`, next to `dist`); `CHANGELOG_FILE` overrides the path. It is read once per process. An entry that is not in the documented format or lacks a language is skipped, so the page never shows half of an entry. When the file is missing the list is empty.
- The format (heading `## PR <number or range> · <section> · <title>` and one `- RU|EN|KK|ZH · text` line per language) and the ban on personal data and keys are checked in CI by `scripts/changelog.test.mjs`.
