import { readdir, readFile, stat } from 'node:fs/promises';

const assetDirectory = new URL('../dist/assets/', import.meta.url);
// Bumped 80 KiB -> 84 KiB for PR 270 (Department Tree UI): the prior budget had only ~19 B of
// headroom left on main, not enough for any new page's CSS. The department tree/detail layout
// added here was kept lean (reusing existing admin-card/Badge/admin-form__hint/admin-membership-list
// rules instead of introducing parallel ones) before resorting to this bump.
// Bumped 84 KiB -> 88 KiB for UI refresh PR 314 (department tree): PRs 310-313 brought the shell
// and org-structure pages to the prototypes and left under 800 B of headroom; the tree row, its
// toolbar and the wrapping manager/action rows needed ~1.1 KB more. A dead-class scan found only
// .learner-btn--completed (removed); the tree reuses admin-section-card, admin-code and avatars.
// Bumped 88 KiB -> 90 KiB for checklist option rows with popup hints (the headroom was ~14 B).
// Bumped 90 KiB -> 92 KiB for the checklist folder tree (PR 396): only ~100 B of headroom were left. The tree itself reuses the
// department-tree rules; the new CSS is the two-column layout, the breadcrumbs and the narrow-screen picker.
// Bumped 92 KiB -> 94 KiB for the checklist criteria grid and drag handles (PR 402/403): the budget had ~280 B left; the shared
// header/row grid with its card layout needed ~700 B.
// Bumped 94 KiB -> 95 KiB for the preview device frame (PR 458): the budget had 13 B left; the frame, the toolbar and the touch sizes
// of a tablet/phone needed ~480 B. The two panel rules (width, margin) moved to the frame instead of being duplicated.
// PR 504 adds an 875 B stylesheet for the QR sheet preview and print layout.
// The existing bundle occupied 97,155 B, leaving 125 B under the previous cap.
// PR 566 (visual foundation, direction "C + indigo"): merged the login patch stylesheets and removed two dead
// checklist rules, which kept the net growth of the new tokens and card rules to ~0. The budget is raised
// 96 KiB -> 100 KiB on purpose, not to absorb PR 566: PR 567-569 replace the old component rules with the new
// light ones, and during that transition old and new rules coexist in the bundle. Each of those PRs must delete
// what it replaces, and PR 570 (acceptance) re-checks that the bundle fits in 96 KiB again.
// Bumped 100 KiB -> 110 KiB on the owner's decision (2026-11-24): PR 520 (analytics dashboard) left 14 B of headroom, and PR 521
// (check map) needs new rules. The extra ~10 KiB costs a few tenths of a second on the slowest phone connection.
// Bumped 110 KiB -> 120 KiB for PR 557 (longread look: theme panel, fonts, chapter background, templates): PR 556 left ~100 B of headroom,
// so every following longread block or panel would have stopped at this check. The new rules are small (~1 KB); the rest is room for PR 558+.
// Bumped 120 KiB -> 124 KiB for PR 587 (preview as reader: device switch, frames, preview-only theme): the new rules are ~0.6 KB over the cap.
// Bumped 124 KiB -> 126 KiB for PR 590 (animated illustrations): the player has its own 0.8 KB stylesheet loaded only on pages with an animation, but every chunk counts here.
// PR 589 keeps font assets separate, and the animation player reuses the reader’s print styles.
// Bumped to 124 KiB for PR 591 (the «Animate» window and the movement player): ~3 KB of rules in two chunks loaded only on demand, but every chunk counts here.
// Bumped 124 KiB -> 128 KiB for PR 593 (reader search, bookmarks, notes and the labelled list filters): ~2 KB of new rules, ~2 KB of room for PR 594+.
// Bumped 128 KiB -> 132 KiB for PR 594 (gallery, before and after, counters, steps with a picture): ~3.9 KB of rules in one chunk loaded only on a page with such a block, but every chunk counts here.
// Bumped 132 KiB -> 136 KiB for PR 617 (sign-in pages rework): the method switch, the two-column compact form, the organization QR, the appearance tabs, the file button and
// the start-page background slots are ~3.5 KB of rules; the old QR-panel component was deleted with its markup and no dead rule was left behind.
// Bumped 136 KiB -> 140 KiB for PR 619 (test editor frame): the contents column, the add panel and the grid that keeps every field inside its card are ~3 KB of rules.
// Bumped 140 KiB -> 144 KiB for PR 621 (question fields): the folded extras, the sample next to the answer editor and the option rows are ~1.7 KB of rules.
// Bumped 144 KiB -> 152 KiB for PR 621-622 (type editors, screens and look tab with its sample); PR 623-624 still need room.
// Bumped 152 KiB -> 156 KiB for PR 627 (the test editor follows the mockup: one skin file with the tokens, the header, the tabs, the card grid and the
// three screens that had no own rules, ~8 KB, plus the font faces of the mockup, 1.4 KB). It is loaded only with the editor page, not with the first screen.
// Bumped 156 KiB -> 163 KiB later in PR 627: the question card (heading with the type, options, folded extras) follows the mockup too.
// Bumped 163 KiB -> 166 KiB in PR 630: learner start, result summary and answer list screens follow the mockup.
// Bumped 166 KiB -> 168 KiB in PR 635: drop zone, progress bar, picture preview and the list of uploaded pictures of the longread editor.
// Bumped 168 KiB -> 172 KiB in PR 638: editor header, segmented device switch, chapter tools, chapter banner and the floating formatting bar.
// Bumped 172 KiB -> 174 KiB in PR 640: reader banner, contents card with chapter statuses, preview switches.
// Bumped 174 KiB -> 178 KiB in PR 641: analytics (numbers, two-column cards, bars, readers list) and the organization setting; the budget had ~0.7 KB left.
// Bumped 178 KiB -> 182 KiB: the block gallery dialog with icon tiles, own colours of a longread (page, text, headings) and the redrawn characters.
// Bumped 182 KiB -> 184 KiB in stage 27.8: dynamic group rule, competency matrix and the structure snapshots card (~2 KB); stages 27.1-27.7 used the old room.
// Bumped 184 KiB -> 190 KiB in stage 27.10: the assignments calendar, the by-course cards, the status tiles and the results histogram (~4.6 KB).
// Bumped 190 KiB -> 192 KiB in stage 27.11: the review of works screen (cards, tab bar, score window, ~2.3 KB).
// Bumped 192 KiB -> 198 KiB in stage 27.12: analytics and reports screens (charts, tables, dialogs, ~4.3 KB).
// Bumped 198 KiB -> 201 KiB in stage 27.13: the home page (chart, cards, heat map, system state) and the unified dashboard (~2.2 KB over the budget).
// Bumped 201 KiB -> 205 KiB in stage 27.14: the screen «Учебные материалы» (left panel, project head, folder path, member and picker lists; ~3.3 KB over the budget).
// Bumped 205 KiB -> 225 KiB in stage 27 (shell, cards and lists as in the reference): the top bar, sidebar, icon tiles, library cards and tabs (~18 KB over the budget).
// Bumped 225 KiB -> 230 KiB in stage 27.16: the analytics page of longreads and the covers of library cards (~0.6 KB over the budget, 5 KiB left for the next stages).
// Bumped 230 KiB -> 240 KiB in stage 27.18: the check map, the workplace QR cards and the code page (~4.5 KB over the budget, ~5.5 KiB left for the next stages).
// Bumped 240 KiB -> 250 KiB in the look-fix PR: top bar menus, «Switch account» window, space cards and the dashboard as in the reference (owner approved).
// Bumped 250 KiB -> 266 KiB in stage 28.2 (owner approved 2026-12-24): the dashboard, the unified dashboard, the shell as in the reference and the window frame (~8.6 KB over the budget
// after the replaced dashboard rules and the repeated shell declarations were removed).
// Bumped 266 KiB -> 288000 B in stage 28.3 (owner approved 2026-12-25): courses, tasks, materials, projects, certificates and their 20 windows as in the reference (~12.5 KB over the budget).
// Bumped 288000 -> 304000 B for the unfinished parts of stages 28.2-28.4 (owner approved 2026-12-26): the windows and lists of those stages as in the reference (~6 KB over), with room for the next stage.
// Bumped 304000 -> 320000 B in stage 28.6 (owner approved 2026-12-26): analytics, the report builder, reports and the check map as in the reference.
// Raised 320000 -> 328000 B in stage 28.7 (owner approved 2026-12-27): the workplace, notification and escalation screens and windows as in the reference.
// Raised 328000 -> 336000 B in stage 28.8 (owner approved 2026-12-27): the organisation screen with its tabs, positions, automatic rules and user fields as in the reference.
// Raised 336000 -> 352000 B in stage 28.9 (owner approved 2026-12-28): the rights matrix, roles, password policy, audit journal and security screens as in the reference.
// Raised 352000 -> 376000 B in stage 28.10 (owner approved 2026-12-28): the system and account screens and the new features added with them.
// Raised 376000 -> 408000 B in stage 28.11 (owner approved 2026-12-28): the longread, test and checklist features added in the studio.
// Lowered 408000 -> 390000 B in «Порядок в стилях» (stage 28.11): the shared stylesheet is split by screen (383550 B after the split).
const maximumCssBytes = 390_000;
// The styles that every screen waits for on the first opening (the stylesheets of index.html). Screens bring the rest with them
// (build/split-styles.ts), so this is the number a person feels; it is kept low on purpose.
const maximumFirstLoadCssBytes = 80_000;

const cssAssets = (await readdir(assetDirectory)).filter((file) => file.endsWith('.css'));

if (cssAssets.length === 0) {
  throw new Error('No generated CSS asset was found in dist/assets.');
}

const sizes = await Promise.all(
  cssAssets.map(async (file) => ({
    file,
    bytes: (await stat(new URL(file, assetDirectory))).size,
  })),
);
const totalBytes = sizes.reduce((total, asset) => total + asset.bytes, 0);

console.log(
  `CSS bundle: ${sizes.map(({ file, bytes }) => `${file} (${bytes} B)`).join(', ')}; total ${totalBytes} B`,
);

const html = await readFile(new URL('../index.html', assetDirectory), 'utf8');
const firstLoad = [...html.matchAll(/<link rel="stylesheet"[^>]*href="\/assets\/([^"]+\.css)"/g)].map((match) => match[1]);

if (firstLoad.length === 0) {
  throw new Error('No stylesheet link was found in dist/index.html.');
}

const firstLoadBytes = sizes.filter(({ file }) => firstLoad.includes(file)).reduce((total, asset) => total + asset.bytes, 0);

console.log(`CSS of the first opening: ${firstLoadBytes} B`);

if (firstLoadBytes > maximumFirstLoadCssBytes) {
  throw new Error(`CSS of the first opening exceeds the ${maximumFirstLoadCssBytes} B budget by ${firstLoadBytes - maximumFirstLoadCssBytes} B.`);
}

if (totalBytes > maximumCssBytes) {
  throw new Error(`CSS bundle exceeds the ${maximumCssBytes} B budget by ${totalBytes - maximumCssBytes} B.`);
}
