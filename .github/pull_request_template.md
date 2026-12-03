## Что сделано

<!-- Кратко: что изменено и зачем -->

## Тип изменения

- [ ] Новая фича
- [ ] Исправление бага
- [ ] Рефакторинг
- [ ] Документация / план
- [ ] Security / dependencies
- [ ] CI / инфраструктура

## Work item

<!-- Canonical work item: #issue | stable-id | N/A -->
Work item:

## Scope

<!-- Какие файлы и поведение входят в этот PR -->
- В scope:
- Вне scope:

## Проверки

- [ ] `[Check] Lint: OK / FAIL / not run / not found`
- [ ] `[Check] Types: OK / FAIL / not run / not found`
- [ ] `[Check] Tests: OK / FAIL / not run / not found`
- [ ] `[Check] Build: OK / FAIL / not run / not found`
- [ ] Коммит не идёт напрямую в `main`
- [ ] Нет захардкоженных секретов / токенов

## Риск

<!-- Low / Medium / High и краткая причина -->
Risk:

## Rollback plan

<!-- Как безопасно откатить изменение -->

## Docs impact

<!--
Для mapped source change перечислите изменённые current owner-docs.
Если manual owner-doc не требует изменения, используйте точный формат:
Docs-Impact: reviewed-no-change — <конкретная причина>
Пустая причина, N/A/TBD или ослабление docs gate не принимаются DOC-10.
-->
Docs-Impact:

<!--
Если менялись страницы веба или контроллеры API, нужна запись в `CHANGELOG.md`.
Если пользователь ничего не заметит, строка: Changelog: not-needed — <конкретная причина>
-->
Changelog:

### Документация (обязательно для любого агента: Claude, Codex, GPT)

- [ ] Карта моделей `docs/contracts/DOMAIN_MODEL_MAP.md` обновлена или модели не менялись
- [ ] Глоссарий и ADR обновлены или новых терминов и решений нет
- [ ] Контракт области и `pnpm docs:generate` выполнены или API не менялся
- [ ] Миграция описана в `MIGRATION_BACKUP_POLICY.md` или миграции нет
- [ ] Изменение заметно пользователю: запись в `CHANGELOG.md` добавлена (PR, раздел, RU, EN, KK, ZH) или изменение не видно пользователю
- [ ] Выполненный пункт плана отмечен (✅, статус, критерии)
- [ ] Каждый факт в документах сверен с кодом; ветка создана от свежего main под этот PR; самопроверка выполнена агентом

## Что проверить вручную

<!-- Что нужно потестировать руками после мержа (если есть) -->

## Автор изменений

- [ ] Claude (Anthropic)
- [ ] Codex (OpenAI)
- [ ] Custom GPT (API)
- [ ] Human
