// Takes the reference snapshots and the measurements of the single mockup reference «Управление обучением»
// (apps/e2e/mockup-reference/admin-app/mockup.html). Run it only on the owner's word, when the reference version changes:
//   node scripts/admin-mockup-snapshots.mjs
// Writes into apps/e2e/mockup-reference/admin-app/: the PNG snapshots, layout.json (numbers per screen and width) and
// screens.json (the list of screens with their composition, the app route and the stage 27 module). Deterministic: the clock
// and Math.random are fixed, animations are off, every page starts from the clean demo data of the mockup.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const dir = fileURLToPath(new URL('../apps/e2e/mockup-reference/admin-app/', import.meta.url));
const mockup = `file://${dir}mockup.html`;
const measureSrc = readFileSync(`${dir}measure.js`, 'utf8');
const VERSION = 41;
const FIXED_TIME = '2026-12-15T09:00:00';

// id -> [title, group, stage 27 module, route of the current app or null]
const VIEWS = {
  dashboard: ['Дашборд', 'Главное', 'дашборд', '/admin'],
  bi: ['Единый дашборд', 'Главное', 'дашборд', null],
  courses: ['Курсы', 'Обучение', 'курсы и папки', '/admin/courses'],
  tasks: ['Задание', 'Обучение', 'задания', null],
  materials: ['Материалы', 'Обучение', 'материалы', '/admin/materials'],
  lm: ['Учебные материалы', 'Обучение', 'материалы', '/admin/material-library'],
  certs: ['Сертификаты', 'Обучение', 'результаты', '/admin/results'],
  users: ['Пользователи', 'Люди', 'пользователи', '/admin/users'],
  ucard: ['Карточка сотрудника', 'Люди', 'пользователи', '/employee-card'],
  team: ['Моя команда', 'Люди', 'пользователи', '/manager'],
  assignments: ['Назначения', 'Люди', 'назначения', '/admin/assignments'],
  review: ['Проверка работ', 'Люди', 'назначения', '/learn/assessment-reviews'],
  results: ['Результаты', 'Люди', 'результаты', '/admin/results'],
  analytics: ['Аналитика', 'Аналитика', 'отчёты и анализ прогресса', '/admin/results/courses'],
  reports: ['Отчёты', 'Аналитика', 'отчёты и анализ прогресса', null],
  geomap: ['Карта проверок', 'Аналитика', 'отчёты и анализ прогресса', null],
  badge: ['Бейдж и QR', 'Рабочие места', 'настройки', '/badge'],
  wqr: ['QR рабочих мест', 'Рабочие места', 'настройки', null],
  notifc: ['Уведомления', 'Рабочие места', 'настройки', '/learn/notifications'],
  'st-longread': ['Лонгрид', 'Студия', 'студия', '/admin/longreads'],
  'st-checklist': ['Чек-лист', 'Студия', 'студия', '/admin/checklists'],
  'st-test': ['Тест', 'Студия', 'студия', '/admin/assessments'],
  live: ['Сессия проверки', 'Студия', 'студия', '/admin/checklists/sessions'],
  org: ['Организационная структура', 'Организация', 'пользователи', '/admin/departments'],
  pos: ['Должности', 'Организация', 'пользователи', '/admin/positions'],
  arules: ['Автоназначение', 'Организация', 'пользователи', '/admin/org-structure-tools'],
  ufl: ['Поля пользователя', 'Организация', 'пользователи', '/admin/user-fields'],
  uimp: ['Импорт пользователей', 'Организация', 'пользователи', '/admin/users/import'],
  roles: ['Роли', 'Доступ и безопасность', 'оболочка и роли', '/admin/roles'],
  perms: ['Роли и права', 'Доступ и безопасность', 'оболочка и роли', '/admin/custom-roles'],
  pwd: ['Политика паролей', 'Доступ и безопасность', 'журнал аудита и безопасность', null],
  sec: ['Безопасность', 'Доступ и безопасность', 'журнал аудита и безопасность', '/admin/security'],
  audit: ['Журнал аудита', 'Доступ и безопасность', 'журнал аудита и безопасность', '/admin/audit-log'],
  look: ['Оформление', 'Система', 'настройки', '/admin/appearance'],
  ai: ['AI-помощник', 'Система', 'настройки', '/admin/ai'],
  escal: ['Уведомления и эскалации', 'Система', 'настройки', null],
  profile: ['Профиль', 'Система', 'настройки', '/profile'],
  whatsnew: ['Что нового', 'Помощь', 'настройки', '/admin/whats-new'],
  spaces: ['Пространства', 'Аккаунт', 'оболочка и роли', null],
  portal: ['Мой портал', 'Портал пользователя', 'портал пользователя', '/learn'],
  ptcourses: ['Мои курсы', 'Портал пользователя', 'портал пользователя', '/learn/courses'],
  pttests: ['Мои тесты', 'Портал пользователя', 'портал пользователя', '/learn/assessments'],
  ptcerts: ['Сертификаты (портал)', 'Портал пользователя', 'портал пользователя', '/learn/certificates'],
  ptmats: ['Материалы (портал)', 'Портал пользователя', 'портал пользователя', '/learn/materials'],
  ptnotif: ['Уведомления (портал)', 'Портал пользователя', 'портал пользователя', '/learn/notifications'],
};
// Layout of the files: one folder per module, one folder per screen, one file per size and theme, and `parts/` with every block of the
// screen cut out separately (so that the screen can be rebuilt piece by piece).
const FOLDERS = { 'Главное': '01-glavnoe', 'Обучение': '02-obuchenie', 'Люди': '03-lyudi', 'Аналитика': '04-analitika', 'Рабочие места': '05-rabochie-mesta', 'Студия': '06-studiya', 'Организация': '07-organizaciya', 'Доступ и безопасность': '08-dostup', 'Система': '09-sistema', 'Помощь': '10-pomoshch', 'Аккаунт': '11-akkaunt', 'Портал пользователя': '12-portal' };
const place = (id) => (id.startsWith('dlg-') ? `13-okna/${id}` : id.startsWith('studio-') ? `06-studiya/${id}` : `${FOLDERS[VIEWS[id][1]]}/${id}`);
const PORTAL = new Set(['portal', 'ptcourses', 'pttests', 'ptcerts', 'ptmats', 'ptnotif']);
// dialogs that open from the demo data: key -> array of D that supplies {id} (or null)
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
const SIZES = [[1366, 900], [1920, 1080], [390, 844]];
const WIDTHS_MEASURE = [360, 768, 1366, 1536, 1920];

// ADMIN_SNAP_ONLY=studio,dialogs runs just those parts (to try a change); screens.json and layout.json are written only by a full run.
const only = (process.env.ADMIN_SNAP_ONLY ?? 'views,measure,compose,dialogs,studio,states,demo').split(',');
const browser = await chromium.launch();
const seedScript = `(() => { let s = 20261215; Math.random = () => (s = (s * 16807) % 2147483647) / 2147483647;
  const st = document.createElement('style'); st.textContent = '*,*::before,*::after{animation:none!important;transition:none!important;caret-color:transparent!important}.dlg{min-width:0}';
  document.addEventListener('DOMContentLoaded', () => document.head.appendChild(st)); })();`;

async function open(width, height, theme) {
  const context = await browser.newContext({ viewport: { width, height }, colorScheme: theme, reducedMotion: 'reduce', deviceScaleFactor: 1 });
  const page = await context.newPage();
  await context.addInitScript(seedScript);
  await page.clock.setFixedTime(new Date(FIXED_TIME));
  await page.goto(mockup);
  await page.waitForFunction(() => typeof P !== 'undefined' && typeof render === 'function');
  await page.evaluate((t) => { P.theme = t; applyTheme(); ui.dlg = null; ui.tour = null; render(); }, theme);
  return { page, context };
}
async function show(page, id, theme) {
  await page.evaluate(([v, portal]) => {
    ui.dlg = null; ui.drw = null; ui.menu = null; ui.pal = null; ui.notif = false;
    if (portal) { P.acct = 'u2'; P.portal = 'portal'; } else { P.acct = 'u1'; P.portal = 'owner'; }
    P.nav = v; render();
  }, [id, PORTAL.has(id)]);
  await page.waitForTimeout(250);
}
const shots = {};
async function snap(target, id, variant, opts = {}) {
  const rel = `${place(id)}/${variant}.png`;
  mkdirSync(dirname(dir + rel), { recursive: true });
  await target.screenshot({ path: dir + rel, ...opts });
  return rel;
}
const record = (id, rel) => { (shots[id] ??= []).push(rel); };

// ---------- views ----------
const layout = {};
const screens = [];
for (const theme of only.includes('views') ? ['light', 'dark'] : []) {
  for (const [w, h] of SIZES) {
    const { page, context } = await open(w, h, theme);
    for (const id of Object.keys(VIEWS)) {
      await show(page, id, theme);
      record(id, await snap(page, id, `${w}${theme === 'dark' ? '-dark' : ''}`));
    }
    await context.close();
  }
}
// ---------- measurements ----------
for (const w of only.includes('measure') ? WIDTHS_MEASURE : []) {
  const { page, context } = await open(w, w < 600 ? 800 : 900, 'light');
  for (const id of Object.keys(VIEWS)) {
    await show(page, id, 'light');
    (layout[id] ??= {})[w] = await page.evaluate(`(${measureSrc})()`);
  }
  await context.close();
}
// ---------- parts: every block of a screen cut out separately ----------
const slug = (t) => t.toLowerCase().replace(/[^a-zа-я0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'blok';
async function cutParts(page, id) {
  const handles = await page.evaluateHandle(() => {
    const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 40 && r.height > 24; };
    const main = document.querySelector('#main') || document.body;
    const all = [...main.querySelectorAll('.card,.kp,.tw,.tb,.sph,.dcard,.mcard,.pcard,section,.xcard')].filter(vis);
    return all.filter((e) => !all.some((o) => o !== e && o.contains(e))).slice(0, 14);
  });
  const list = await handles.getProperties();
  const names = [];
  let n = 0;
  for (const h of list.values()) {
    const el = h.asElement();
    if (!el) continue;
    n += 1;
    const label = await el.evaluate((e) => (e.querySelector('h1,h2,h3,b,.lbl,.t') || e).innerText.split('\n')[0].trim());
    const rel = `${place(id)}/parts/${String(n).padStart(2, '0')}-${slug(label)}.png`;
    mkdirSync(dirname(dir + rel), { recursive: true });
    await el.screenshot({ path: dir + rel }).catch(() => {});
    names.push(rel);
  }
  if (id === 'dashboard') {
    for (const [sel, nm] of [['aside.side', 'shell-sidebar'], ['.tbr,.topbar,header', 'shell-topbar']]) {
      const el = await page.$(sel);
      if (el) { const rel = `${place(id)}/parts/${nm}.png`; await el.screenshot({ path: dir + rel }).catch(() => {}); names.push(rel); }
    }
  }
  return names;
}
// ---------- composition of every screen + components ----------
const compose = `(() => {
  const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1; };
  const txt = (e) => (e.innerText || e.getAttribute('aria-label') || e.getAttribute('title') || '').replace(/\\s+/g, ' ').trim();
  const uniq = (a) => [...new Set(a.filter(Boolean))].slice(0, 40);
  const main = document.querySelector('#main') || document.body;
  return {
    headings: uniq([...main.querySelectorAll('h1,h2,h3')].filter(vis).map(txt)),
    buttons: uniq([...main.querySelectorAll('button,.btn,a.btn')].filter(vis).map(txt).filter((t) => t && t.length < 60)),
    tabs: uniq([...main.querySelectorAll('[role=tab],.tab,.tabs button,.seg button')].filter(vis).map(txt)),
    fields: uniq([...main.querySelectorAll('input,select,textarea')].filter(vis).map((e) => e.getAttribute('placeholder') || e.getAttribute('aria-label') || e.name || e.type)),
    columns: uniq([...main.querySelectorAll('th')].filter(vis).map(txt)),
  };
})()`;
if (only.includes('compose')) {
  const { page, context } = await open(1366, 900, 'light');
  for (const id of Object.keys(VIEWS)) {
    await show(page, id, 'light');
    const c = await page.evaluate(compose);
    const parts = await cutParts(page, id);
    const [title, group, module, route] = VIEWS[id];
    screens.push({
      id, kind: 'view', title, group, role: PORTAL.has(id) ? 'portal' : 'owner', composition: c,
      snapshots: shots[id], parts, appRoute: route, appStatus: route ? `ожидает PR стадии 27 (${module})` : `нет экрана в приложении (стадия 27: ${module})`,
      stage27: module, scenarios: [],
    });
  }
  // components: computed styles of the main building blocks
  await show(page, 'users', 'light');
  var components = await page.evaluate(`(() => {
    const pick = (sel) => { const e = [...document.querySelectorAll(sel)].find((x) => { const r = x.getBoundingClientRect(); return r.width > 1 && r.height > 1; }); if (!e) return null; const s = getComputedStyle(e);
      return { fontSize: s.fontSize, fontWeight: s.fontWeight, fontFamily: s.fontFamily.split(',')[0], color: s.color, background: s.backgroundColor, borderRadius: s.borderRadius, padding: s.padding, height: Math.round(e.getBoundingClientRect().height), border: s.border }; };
    const out = {}; for (const [k, sel] of Object.entries({ button: '.btn', buttonPrimary: '.btn.pri', card: '.card', input: 'input', sideItem: '.ni', sideItemActive: '.ni.on', sideGroup: '.sb-g', heading1: 'h1', tableHead: 'th', tableCell: 'td', badge: '.badge', topbar: '.tbr,.topbar,header' })) out[k] = pick(sel);
    out.tokens = Object.fromEntries(['--color-primary', '--color-bg', '--color-surface', '--color-text', '--sidebar-bg', '--sidebar-muted'].map((n) => [n, getComputedStyle(document.documentElement).getPropertyValue(n).trim()]));
    return out; })()`);
  await context.close();
  layout.__components = components;
}
// ---------- dialogs ----------
const dlgShots = {};
for (const theme of only.includes('dialogs') ? ['light', 'dark'] : []) {
  for (const [w, h] of [[1366, 900], [390, 844]]) {
    if (theme === 'dark' && w === 390) continue;
    const { page, context } = await open(w, h, theme);
    for (const [key, src] of Object.entries(DIALOGS)) {
      await show(page, 'dashboard', theme);
      const ok = await page.evaluate(([k, s]) => {
        try { if (s && s[0] === '!') (0, eval)(s.slice(1));
          else { const a = s && s[0] === '=' ? (0, eval)(s.slice(1)) : s && D[s] && D[s][0] ? { id: D[s][0].id } : {}; openDlg(k, a); }
          return !!document.querySelector('.dlg'); } catch (e) { return false; }
      }, [key, src]);
      if (!ok) { console.log('dialog did not open:', key); continue; }
      await page.waitForTimeout(150);
      (dlgShots[key] ??= []).push(await snap(page, `dlg-${key}`, `${w}${theme === 'dark' ? '-dark' : ''}`));
      if (theme === 'light' && w === 1366) {
        var meta = (typeof meta === 'undefined') ? {} : meta;
        const comp = await page.evaluate(`(() => { const d = document.querySelector('.dlg'); const t = (e) => (e.innerText || '').replace(/\\s+/g, ' ').trim(); return { title: t(d.querySelector('h2,h3,.dh,b') || d).slice(0, 80), buttons: [...d.querySelectorAll('button')].map(t).filter(Boolean).slice(0, 12), fields: [...d.querySelectorAll('input,select,textarea')].map((e) => e.getAttribute('placeholder') || e.getAttribute('aria-label') || e.type).slice(0, 20) }; })()`);
        screens.push({ id: `dlg-${key}`, kind: 'dialog', title: comp.title, group: 'Окна', role: 'owner', composition: comp, snapshots: dlgShots[key], appRoute: null, appStatus: 'ожидает PR стадии 27 (окно)', stage27: 'окна', scenarios: [] });
      }
    }
    await context.close();
  }
}
for (const s of screens) if (s.kind === 'dialog') s.snapshots = dlgShots[s.id.slice(4)];
// ---------- studio: editors and reading modes ----------
const studio = [['longread', 'lr3', 'Лонгрид «Добро пожаловать в команду»'], ['checklist', 'cl1', 'Чек-лист «Открытие смены»'], ['test', null, 'Тест']];
for (const theme of only.includes('studio') ? ['light', 'dark'] : []) {
  const { page, context } = await open(1366, 900, theme);
  for (const [kind, id, title] of studio) {
    await show(page, `st-${kind}`, theme);
    await page.evaluate(([k, i]) => { const it = i ? D.lib[k].find((x) => x.id === i) : D.lib[k][0]; ACT.lopen({ dataset: { id: `${k}|${it.id}` } }); }, [kind, id]).catch(() => {});
    await page.waitForTimeout(1200);
    const frame = page.frames().find((f) => f !== page.mainFrame());
    for (const view of ['edit', 'run']) {
      if (frame) await frame.evaluate((v) => { S.view = v; render(); }, view).catch(() => {});
      await page.waitForTimeout(500);
      const sid = `studio-${kind}-${view}`;
      (shots[sid] ??= []).push(await snap(page, sid, `1366${theme === 'dark' ? '-dark' : ''}`));
    }
  }
  await context.close();
}
for (const [kind, , title] of studio) {
  for (const view of ['edit', 'run']) {
    const sid = `studio-${kind}-${view}`;
    screens.push({ id: sid, kind: 'studio', title: `${title}: ${view === 'edit' ? 'редактор' : 'чтение'}`, group: 'Студия', role: 'owner', composition: {}, snapshots: shots[sid], appRoute: kind === 'test' ? '/admin/assessments/:assessmentId/edit' : kind === 'longread' ? '/admin/longreads/:id' : '/admin/checklists', appStatus: 'ожидает PR стадии 27 (студия)', stage27: 'студия', scenarios: [] });
  }
}

// ---------- states: tabs, menus, drawers and other states inside every page ----------
// Every visible tab and every distinct `data-a` action of a page is clicked once on a fresh page; when the screen changes
// (menu, drawer, dialog, other tab or list) the result is a snapshot `<screen>/states/NN-<kind>-<name>.png` (1366 px, light theme).
// Drawer tabs are taken one level deeper. The list is written to states.json.
const states = {};
const SKIP_ACT = new Set(['page', 'close', 'cfpg']);
if (only.includes('states')) {
  const probe = `(() => { const m = document.querySelector('#main') || document.body; const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1; };
    const tabs = [...m.querySelectorAll('[role=tab],.tabs button,.seg button,.tab')].filter(vis).map((e) => (e.innerText || e.getAttribute('aria-label') || '').trim());
    const seen = new Set(); const acts = []; let idx = -1;
    for (const e of m.querySelectorAll('[data-a]')) { if (!vis(e)) continue; idx += 1; const key = [e.dataset.a, e.dataset.f ?? '', e.dataset.v ?? '', e.dataset.k ?? ''].join('|'); if (seen.has(key)) continue; seen.add(key); acts.push({ a: e.dataset.a, idx, label: (e.innerText || e.getAttribute('aria-label') || e.dataset.v || '').trim().slice(0, 30) }); }
    return { tabs, acts }; })()`;
  const sig = `(() => { const m = document.querySelector('#main') || document.body; return [m.querySelectorAll('*').length, ui.menu ? 1 : 0, ui.drw ? JSON.stringify(ui.drw).length : 0, document.querySelector('.dlg') ? document.querySelector('.dlg').innerText.length : 0, m.innerText.length].join('|'); })()`;
  const fresh = async () => { const o = await open(1366, 900, 'light'); return o; };
  for (const id of Object.keys(VIEWS)) {
    const { page, context } = await fresh();
    await show(page, id, 'light');
    const { tabs, acts } = await page.evaluate(probe);
    const base = await page.evaluate(sig);
    const list = [];
    const take = async (kind, label, depth) => {
      const n = list.length + 1;
      if (n > 60) return;
      const rel = `${place(id)}/states/${String(n).padStart(2, '0')}-${kind}-${slug(label)}.png`;
      mkdirSync(dirname(dir + rel), { recursive: true });
      await page.waitForTimeout(200);
      await page.screenshot({ path: dir + rel });
      list.push({ kind, label, file: rel });
    };
    const reset = async () => { await page.goto(mockup); await page.waitForFunction(() => typeof P !== 'undefined' && typeof render === 'function'); await page.evaluate((t) => { P.theme = t; applyTheme(); ui.tour = null; }, 'light'); await show(page, id, 'light'); };
    for (let i = 0; i < tabs.length && i < 12; i += 1) {
      const ok = await page.evaluate((k) => { const m = document.querySelector('#main') || document.body; const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1; };
        const e = [...m.querySelectorAll('[role=tab],.tabs button,.seg button,.tab')].filter(vis)[k]; if (!e) return false; e.dispatchEvent(new MouseEvent('click', { bubbles: true })); return true; }, i);
      if (ok && (await page.evaluate(sig)) !== base) await take('tab', tabs[i] || `tab${i + 1}`);
      await reset();
    }
    for (const item of acts.filter((x) => !SKIP_ACT.has(x.a)).slice(0, 28)) {
      const a = item.a;
      const ok = await page.evaluate((k) => { const m = document.querySelector('#main') || document.body; const vis = (e) => { const r = e.getBoundingClientRect(); return r.width > 1 && r.height > 1; };
        const e = [...m.querySelectorAll('[data-a]')].filter(vis)[k]; if (!e) return false; e.dispatchEvent(new MouseEvent('click', { bubbles: true })); return true; }, item.idx);
      if (ok && (await page.evaluate(sig)) !== base) {
        await take('act', item.label ? `${a}-${item.label}` : a);
        const dtabs = await page.evaluate(() => [...document.querySelectorAll('.drw [role=tab],.drw .tabs button,.drw .seg button')].filter((e) => e.getBoundingClientRect().width > 1).map((e) => (e.innerText || '').trim()));
        for (let k = 1; k < dtabs.length && k < 6; k += 1) {
          await page.evaluate((j) => { [...document.querySelectorAll('.drw [role=tab],.drw .tabs button,.drw .seg button')].filter((e) => e.getBoundingClientRect().width > 1)[j]?.dispatchEvent(new MouseEvent('click', { bubbles: true })); }, k);
          await take('drawer', `${a}-${dtabs[k]}`);
        }
      }
      await reset();
    }
    states[id] = list;
    await context.close();
  }
  writeFileSync(`${dir}states.json`, `${JSON.stringify(states, null, 1)}\n`);
}

// ---------- demo data: the same set for the mockup and for the test stand (apps/api/prisma/mockup-demo-data.json) ----------
if (only.includes('demo')) {
  const { page, context } = await open(1366, 900, 'light');
  const data = await page.evaluate(() => {
    const iso = (t) => (typeof t === 'number' ? new Date(t).toISOString() : t ?? null);
    const pick = (list, keys) => list.map((x) => Object.fromEntries(keys.map((k) => [k, Array.isArray(x[k]) ? [...x[k]] : x[k] ?? null])));
    return {
      version: 41,
      fixedTime: '2026-12-15T09:00:00',
      organization: { name: 'LearnSpace', slug: 'learnspace-demo' },
      departments: pick(D.deps, ['id', 'name', 'parent', 'head']),
      groups: pick(D.groups, ['id', 'name']),
      positions: pick(D.pos, ['id', 'name', 'courses']),
      users: D.users.map((u) => ({ id: u.id, firstName: u.fn, lastName: u.ln, middleName: u.mn || null, email: u.email, role: u.role, roles: u.roles ? [...u.roles] : [u.role], status: u.status, department: u.dep, position: u.pos, groups: [...(u.groups || [])], phone: u.phone || null, lastLoginAt: iso(u.last), createdAt: iso(u.created) })),
      courses: D.courses.map((c) => ({ id: c.id, title: c.title, description: c.desc, status: c.status, instructors: [...(c.instructors || [])], color: c.color || null, folder: c.folder || null, certMonths: c.certMonths ?? null, updatedAt: iso(c.updated) })),
      lessons: pick(D.lessons, ['id', 'course', 'title', 'slug', 'type', 'status', 'order', 'desc', 'dur', 'folder']),
      tests: pick(D.tests, ['id', 'title', 'course', 'pass']),
      assignments: D.assign.map((a) => ({ id: a.id, course: a.course, user: a.uid, due: iso(a.due), status: a.status, progress: a.progress, score: a.score ?? null, source: a.src || null, createdAt: iso(a.created) })),
      results: D.results.map((r) => ({ id: r.id, user: r.uid, test: r.test, course: r.course, score: r.score, passed: !!r.passed, at: iso(r.at), time: r.time ?? null })),
      certificates: D.certs.map((c) => ({ id: c.id, user: c.uid, course: c.course, at: iso(c.at), no: c.no })),
      materials: D.mats.map((m) => ({ id: m.id, title: m.title, fileName: m.fname || null, kind: m.kind, mime: m.mime || null, size: m.size ?? null, url: m.url || null, description: m.desc || null, status: m.status, folder: m.folder || null, addedAt: iso(m.added) })),
      folders: JSON.parse(JSON.stringify(D.fold)),
    };
  });
  const sourceStatuses = {};
  for (const u of data.users) sourceStatuses[u.status] = (sourceStatuses[u.status] ?? 0) + 1;
  console.log('demo users by status', JSON.stringify(sourceStatuses));
  writeFileSync(fileURLToPath(new URL('../apps/api/prisma/mockup-demo-data.json', import.meta.url)), `${JSON.stringify(data, null, 1)}\n`);
  await context.close();
}
await browser.close();
if (only.length >= 5 && only.includes('views')) {
writeFileSync(`${dir}layout.json`, `${JSON.stringify(layout, null, 2)}\n`);
writeFileSync(`${dir}screens.json`, `${JSON.stringify({ version: VERSION, fixedTime: FIXED_TIME, screens }, null, 2)}\n`);
}
console.log(`screens: ${screens.length}, files: ${screens.reduce((n, s) => n + (s.snapshots?.length ?? 0), 0)}`);
