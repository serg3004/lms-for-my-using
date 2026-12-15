# Reference of the test editor mockup

> **В архиве с PR 643.** Это старый эталон; актуальный указан в `apps/e2e/mockup-reference/INDEX.md`. Пути ниже даны до переноса: добавляйте `archive/`.

Taken from the artifact "Редактор тестов ЛМС" (version 2, 2026-12-04, card grid) in a light theme at 1366 and 1920 px. Since PR 627 the screenshots are taken with the real fonts of the mockup (Inter and Space Grotesk, the files the app serves itself).

- `assessment-editor/<tab>-<width>.png`: what the editor must look like. The app is brought to the mockup, not the other way round.
- `../layout.json`: the layout of the same tabs measured in the mockup at the width of the content area of the app (1148 and 1702 px wide page, the app has a side menu): cards in the first row, their position and width as a share of the content width, how far the content reaches to the right.
- `../rules.json`: the rules of `apps/e2e/tests/assessment-mockup-layout.spec.ts` and the number of the PR from which each one is on. Rules may only be added or moved earlier (`scripts/check-mockup-rules.mjs` in CI).

Re-take the files only on the owner's word.
