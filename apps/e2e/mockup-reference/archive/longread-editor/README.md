# Reference of the longread mockup

> **В архиве с PR 643.** Это старый эталон; актуальный указан в `apps/e2e/mockup-reference/INDEX.md`. Пути ниже даны до переноса: добавляйте `archive/`.

Taken from the artifact "Редактор лонгридов ЛМС" (https://claude.ai/artifact/Nf3t1QDP191vPjTi7CCtUG, version 1, 2026-12-05) in a light theme at 1366 and 1920 px (a few screens are dark or phone-sized, the name says which). The mockup already uses the LMS tokens (`apps/web/src/styles/tokens.css`) and the Manrope font the app serves itself, so the app is brought to the mockup in layout, behaviour and detail, not in colours.

- `longread-editor/<screen>-<width>.png`: what each screen must look like. 27 screens: library (+ create and import dialogs), editor (chapter, selected exercise, selected video, chapter with sections, block gallery, templates, reading settings, look settings, phone width, pictures), dialogs (publish, translations, access, collaboration, exchange, where used), preview (pictures, dark, phone), reader (chapter 1, locked chapter 2, reading preferences), analytics, organisation settings.
- `mockup.html`: the source of the mockup, one file. Open it in a browser to click through every function; read it for exact sizes, spacing and wording. The pictures in the screenshots named `*-photos-*` are a sample image loaded the way the real upload must show it.
- The mockup imitates upload, download and video playback: the real behaviour is in the plan `docs/archive/completed-plans/LONGREAD_MOCKUP_PLAN.md` (PR 634–636).

Re-take the files only on the owner's word.
- `longread-editor/app/<screen>-<width>.png`: the app itself, taken next to the reference by the PR that brought the screen closer (PR 635: `editor-photos` with the drop zone of the block panel, `preview-photos`). They are evidence for the pull request description, not a test baseline.
  PR 637 adds `library`, `library-menu`, `library-create` and `library-import` at 1366 and 1920 px.
  PR 638 adds `editor-chapter1`, `editor-chapter3`, `editor-phone`, `editor-gallery` and `editor-templates` at 1366 and 1920 px.
  PR 639 adds `editor-block`, `editor-settings-reading`, `editor-settings-look`, `dialog-usedin` and `dialog-publish` at 1366 and 1920 px.
  PR 641 adds `analytics` and `org-settings` at 1366 and 1920 px.
  PR 640 adds `reader-chapter1`, `reader-prefs`, `reader-chapter2-locked`, `preview-photos`, `preview-dark` and `preview-phone` at 1366 and 1920 px.
  PR 642 adds `dialog-translations`, `dialog-access`, `dialog-collab` and `dialog-exchange` at 1366 and 1920 px: every one of the 27 screens now has its pair (the spec `longread-mockup-layout.spec.ts` checks it).
