# Указатель эталонов

Сначала откройте эту таблицу. Эталоном служит **только строка со статусом «актуален»**. Всё, что в архиве, лежит для истории и не проверяется.

| Эталон | Артефакт | Версия и дата | Статус | Где снимки и правила |
|---|---|---|---|---|
| «Управление обучением» (оболочка, управление, студия, настройки, портал) | https://claude.ai/artifact/D3Wb46uwBdSRjHck5zCpAy | 39 (снято 2026-12-15, см. `admin-app/README.md`) | **актуален** | `admin-app/` (снимки 111 экранов, `screens.json`, `layout.json`, `EFFECTS.md`, `README.md`; правила `admin-rules.json`) добавлены в PR 644; план: `docs/product/future/ADMIN_MOCKUP_PLAN.md` |
| «Редактор тестов ЛМС» | https://claude.ai/artifact/97PGqhSgSfZXyHXHgrwkq3 (экраны сотрудника) | 2 | в архиве | `archive/assessment-editor/`, `archive/layout.json`, `archive/rules.json` |
| «Редактор лонгридов ЛМС» | https://claude.ai/artifact/Nf3t1QDP191vPjTi7CCtUG | 1 (27 экранов) | в архиве | `archive/longread-editor/`, `archive/longread-layout.json`, `archive/longread-rules.json` |

Если экран есть и в старом, и в новом эталоне, главный новый.

Архивные тесты сверки (`apps/e2e/tests/archive/`) исключены из запуска (`testIgnore` в `apps/e2e/playwright.config.ts`), скрипт измерения лежит в `scripts/archive/`. Защита от ослабления правил (`scripts/check-mockup-rules.mjs`) следит за `admin-rules.json`.
