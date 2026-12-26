// Takes the missing reference snapshots of the single mockup reference «Управление обучением» (stage 28, step 28.0а):
//   node scripts/admin-mockup-matrix.mjs
// The first run of scripts/admin-mockup-snapshots.mjs took only the owner's view and the learner portal in the light and dark themes.
// This script adds, into apps/e2e/mockup-reference/admin-app/ (same folders, new file names):
//   - the theme «Для слабовидящих» (contrast): every page in 1366, 1920 and 390, every dialog and studio screen in 1366, 1920 and 390;
//   - the missing sizes of dialogs and studio screens in the light and dark themes (1920, and 390 dark);
//   - the pages of every other role (administrator, manager, instructor, mentor, learner) in 1366, light theme, in `roles/`;
//   - a check that the mode «Как на компьютере» (no theme chosen) looks exactly like the light or the dark theme of the system.
// The list of new files and the result of the check are added to screens.json (fields `matrix`, `roles`, `autoTheme`).
// Same determinism as the first script: fixed clock, fixed Math.random, animations off, clean demo data on every page.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
// sharp comes from the API package; it only recompresses the PNG files without losing a single pixel (about 15 % smaller)
const sharp = createRequire(new URL('../apps/api/package.json', import.meta.url))('sharp');

const dir = fileURLToPath(new URL('../apps/e2e/mockup-reference/admin-app/', import.meta.url));
const mockup = `file://${dir}mockup.html`;
const FIXED_TIME = '2026-12-15T09:00:00';
const screensFile = JSON.parse(readFileSync(`${dir}screens.json`, 'utf8'));
const screens = screensFile.screens;
const byId = new Map(screens.map((s) => [s.id, s]));
// the folder of a screen is the folder of its first snapshot
const folderOf = (id) => dirname(byId.get(id).snapshots[0]);
const PORTAL = new Set(['portal', 'ptcourses', 'pttests', 'ptcerts', 'ptmats', 'ptnotif']);
// dialogs: the same openers as in admin-mockup-snapshots.mjs (key -> source of arguments)
const DIALOGS = {
  report: null, course: null, task: null, csv: '!ACT.uexp()', import: null, user: null, assign: null, progress: 'assign', due: 'assign', cert: null,
  certview: 'certs', material: null, folder: null, dep: null, group: null, role: null, rptsv: null, ffolder: null, acct: null, lren: null,
  dbname: null, rsnew: null, rpname: null, rpcols: null, fxset: null, lmname: null, lmmem: 'lmp', lmadd: 'lmp', rvw: 'rq', pos: null,
  fld: null, tour: null, keys: null, askai: null, certv: 'certs', ptmv: 'mats', spnew: null, spedit: null, acl: null, cmts: null,
  prelock: "!(() => { D.courses[5].pre = ['c4']; openDlg('prelock', { id: D.courses[5].id }); })()", wedit: null, wscan: 'wp', wprint: null, arule: null, xfer: null, comp: null, geoset: null, esnew: null, chglog: '=({ o: D.courses[0].title })', svnew: "=({ ns: 'users' })",
  mmove: '=({ ids: [D.mats[0].id, D.mats[1].id] })', fparent: "=({ ns: 'courses', n: D.fold.courses[0] })", fmove: "=({ ns: 'courses', cur: '' })",
  cover: "=({ ns: 'courses', id: D.courses[5].id })", rbuild: '=({ rid: RS[0][0] })', rres: '!rrun(rdef(RS[0][0]))', rsname: '=({ cfg: rdef(RS[0][0]) })', lmitem: "=({ kind: 'link' })",
  confirm: '!ACT.cdel({ dataset: { id: D.courses[5].id } })',
};
const STUDIO = [['longread', 'lr3'], ['checklist', 'cl1'], ['test', null]];
const ROLES = ['admin', 'manager', 'instructor', 'mentor', 'learner'];
const sizes = { 1366: [1366, 900], 1920: [1920, 1080], 390: [390, 844] };

const browser = await chromium.launch();
const seedScript = `(() => { let s = 20261215; Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const st = document.createElement('style'); st.textContent = '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}.dlg{min-width:0}';
  document.addEventListener('DOMContentLoaded', () => document.head.appendChild(st)); })();`;

// theme: 'light' | 'dark' | 'contrast' | 'auto-light' | 'auto-dark' (auto = no theme chosen, the system decides)
async function open(width, height, theme) {
  const scheme = theme === 'dark' || theme === 'auto-dark' ? 'dark' : 'light';
  const context = await browser.newContext({ viewport: { width, height }, colorScheme: scheme, reducedMotion: 'reduce', deviceScaleFactor: 1 });
  const page = await context.newPage();
  await context.addInitScript(seedScript);
  await page.clock.setFixedTime(new Date(FIXED_TIME));
  await page.goto(mockup);
  await page.waitForFunction(() => typeof P !== 'undefined' && typeof render === 'function');
  const chosen = theme.startsWith('auto') ? '' : theme;
  await page.evaluate((t) => { P.theme = t; applyTheme(); ui.dlg = null; ui.tour = null; render(); }, chosen);
  return { page, context };
}
const clean = (page) => page.evaluate(() => { ui.dlg = null; ui.drw = null; ui.menu = null; ui.pal = null; ui.notif = false; });
async function showView(page, id, who) {
  await page.evaluate(([v, w]) => {
    ui.dlg = null; ui.drw = null; ui.menu = null; ui.pal = null; ui.notif = false;
    if (w === 'owner') { P.acct = 'u1'; P.portal = 'owner'; }
    else if (w === 'portal') { P.acct = 'u2'; P.portal = 'portal'; }
    else {
      const u = D.users.find((x) => (x.roles || [x.role]).includes(w === 'learner' ? 'learner' : w) && !(w === 'admin' && x.id !== 'u1'));
      P.acct = u.id; P.portal = w === 'learner' ? 'portal' : w;
    }
    P.nav = v; render();
  }, [id, who]);
  await page.waitForTimeout(250);
}
const written = [];
async function snap(target, rel, opts = {}) {
  mkdirSync(dirname(dir + rel), { recursive: true });
  const buffer = await target.screenshot({ ...opts });
  writeFileSync(dir + rel, await sharp(buffer).png({ compressionLevel: 9, adaptiveFiltering: true }).toBuffer());
  written.push(rel);
  return buffer;
}
const variant = (w, theme) => `${w}${theme === 'dark' ? '-dark' : theme === 'contrast' ? '-contrast' : ''}`;
const matrix = {}; // id -> new files
const add = (id, rel) => { (matrix[id] ??= []).push(rel); };

// ---------- 1. every page: contrast theme in 3 sizes ----------
const viewIds = screens.filter((s) => s.kind === 'view').map((s) => s.id);
for (const [w, h] of Object.values(sizes)) {
  const { page, context } = await open(w, h, 'contrast');
  for (const id of viewIds) {
    await showView(page, id, PORTAL.has(id) ? 'portal' : 'owner');
    const rel = `${folderOf(id)}/${variant(w, 'contrast')}.png`;
    await snap(page, rel); add(id, rel);
  }
  await context.close();
}

// ---------- 2. dialogs: missing sizes and the contrast theme ----------
const dialogPlan = [[1920, 'light'], [1920, 'dark'], [390, 'dark'], [1366, 'contrast'], [1920, 'contrast'], [390, 'contrast']];
for (const [w, theme] of dialogPlan) {
  const { page, context } = await open(w, sizes[w][1], theme);
  for (const [key, src] of Object.entries(DIALOGS)) {
    await showView(page, 'dashboard', 'owner');
    const ok = await page.evaluate(([k, s]) => {
      try { if (s && s[0] === '!') (0, eval)(s.slice(1));
        else { const a = s && s[0] === '=' ? (0, eval)(s.slice(1)) : s && D[s] && D[s][0] ? { id: D[s][0].id } : {}; openDlg(k, a); }
        return !!document.querySelector('.dlg'); } catch { return false; }
    }, [key, src]);
    if (!ok) { console.log('dialog did not open:', key, w, theme); continue; }
    await page.waitForTimeout(150);
    const rel = `${folderOf(`dlg-${key}`)}/${variant(w, theme)}.png`;
    await snap(page, rel); add(`dlg-${key}`, rel);
  }
  await context.close();
}

// ---------- 3. studio: editor and reading mode in the missing sizes and the contrast theme ----------
const studioPlan = [[1920, 'light'], [1920, 'dark'], [390, 'light'], [390, 'dark'], [1366, 'contrast'], [1920, 'contrast'], [390, 'contrast']];
for (const [w, theme] of studioPlan) {
  const { page, context } = await open(w, sizes[w][1], theme);
  for (const [kind, lid] of STUDIO) {
    await showView(page, `st-${kind}`, 'owner');
    await page.evaluate(([k, i]) => { const it = i ? D.lib[k].find((x) => x.id === i) : D.lib[k][0]; ACT.lopen({ dataset: { id: `${k}|${it.id}` } }); }, [kind, lid]).catch(() => {});
    await page.waitForTimeout(1200);
    const frame = page.frames().find((f) => f !== page.mainFrame());
    for (const view of ['edit', 'run']) {
      if (frame) await frame.evaluate((v) => { S.view = v; render(); }, view).catch(() => {});
      await page.waitForTimeout(500);
      const sid = `studio-${kind}-${view}`;
      const rel = `${folderOf(sid)}/${variant(w, theme)}.png`;
      await snap(page, rel); add(sid, rel);
    }
  }
  await context.close();
}

// ---------- 4. the pages of every other role: 1366, light theme (the dark theme of a role is the same as the owner's dark theme) ----------
const roles = {};
for (const theme of ['light']) {
  const { page, context } = await open(1366, 900, theme);
  for (const role of ROLES) {
    await showView(page, 'dashboard', role === 'learner' ? 'learner' : role);
    const nav = await page.evaluate(() => NAVV().map((n) => n[0]));
    for (const id of nav) {
      if (!byId.has(id) || byId.get(id).kind !== 'view') continue;
      await showView(page, id, role);
      const rel = `${folderOf(id)}/roles/${role}-${variant(1366, theme)}.png`;
      await snap(page, rel);
      ((roles[role] ??= {})[id] ??= []).push(rel);
    }
  }
  await context.close();
}

// ---------- 5. «Как на компьютере»: no theme chosen must look exactly like the theme of the system ----------
const sha = (b) => createHash('sha256').update(b).digest('hex');
const autoTheme = { checked: [], different: [] };
for (const [auto, plain] of [['auto-light', 'light'], ['auto-dark', 'dark']]) {
  const a = await open(1366, 900, auto);
  const b = await open(1366, 900, plain);
  for (const id of viewIds) {
    await showView(a.page, id, PORTAL.has(id) ? 'portal' : 'owner');
    await showView(b.page, id, PORTAL.has(id) ? 'portal' : 'owner');
    const same = sha(await a.page.screenshot()) === sha(await b.page.screenshot());
    autoTheme.checked.push(`${id}:${plain}`);
    if (!same) autoTheme.different.push(`${id}:${plain}`);
  }
  await a.context.close();
  await b.context.close();
}
await browser.close();

// ---------- screens.json: the new files are added to the existing records ----------
for (const [id, files] of Object.entries(matrix)) {
  const s = byId.get(id);
  s.snapshots = [...new Set([...s.snapshots, ...files])];
}
for (const [role, list] of Object.entries(roles)) {
  for (const [id, files] of Object.entries(list)) {
    const s = byId.get(id);
    (s.roles ??= {})[role] = files;
  }
}
screensFile.matrix = {
  version: 1,
  themes: ['light', 'dark', 'contrast', 'auto'],
  sizes: [1366, 1920, 390],
  roles: ['owner', ...ROLES],
  note: 'Files with -contrast are the theme «Для слабовидящих»; roles/<role>-<size>.png are the pages of other roles; auto = no theme chosen.',
};
screensFile.autoTheme = autoTheme;
writeFileSync(`${dir}screens.json`, `${JSON.stringify(screensFile, null, 2)}\n`);
console.log(`new files: ${written.length}`);
console.log(`auto theme checked: ${autoTheme.checked.length}, different: ${autoTheme.different.length}`, autoTheme.different.slice(0, 10));
