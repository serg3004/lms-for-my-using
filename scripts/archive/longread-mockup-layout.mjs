// Takes the geometry of the longread mockup (apps/e2e/mockup-reference/archive/longread-editor/mockup.html) and writes
// apps/e2e/mockup-reference/archive/longread-layout.json. Run it only on the owner's word, together with new reference snapshots:
//   node scripts/archive/longread-mockup-layout.mjs
// For every screen: how wide the content is, where the panels stand and how wide they are (shares of the content width),
// and the smallest text size. The layout test of the app compares the app screens with these numbers, never pixel by pixel.
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const dir = fileURLToPath(new URL('../../apps/e2e/mockup-reference/archive/', import.meta.url));
const mockup = `file://${dir}longread-editor/mockup.html`;
const sizes = [[1366, 900], [1920, 1080]];
const extraWidths = [[360, 780], [768, 1024], [1536, 864]];
const keyScreens = new Set(['library', 'editor-chapter1', 'reader-chapter1', 'analytics']);

const measure = () => {
  const visible = (el) => el && el.getClientRects().length > 0;
  const wrap = document.querySelector('.wrap') ?? document.body;
  const area = wrap.getBoundingClientRect();
  const share = (el) => { const r = el.getBoundingClientRect(); return { x: +((r.left - area.left) / area.width).toFixed(3), w: +(r.width / area.width).toFixed(3) }; };
  const dialog = [...document.querySelectorAll('dialog')].find((d) => d.open);
  const panels = {};
  const take = (name, selector) => { const el = document.querySelector(selector); if (visible(el)) panels[name] = share(el); };
  take('chapters', '#side'); take('canvas', '#canvas'); take('props', '#props');
  take('toc', '.rws > nav'); take('page', '#rpage');
  take('table', '.card.tw'); take('kpis', '.kpis');
  document.querySelectorAll('.two > *').forEach((el, i) => { if (visible(el) && i < 2) panels[`chart${i + 1}`] = share(el); });
  const columns = [...document.querySelectorAll('.card.tw th')].map((th) => th.textContent.trim()).filter(Boolean);
  let minFont = 99;
  const walker = document.createTreeWalker(dialog ?? wrap, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const el = node.parentElement; const text = (node.textContent ?? '').trim();
    if (!text || !visible(el)) continue;
    const style = getComputedStyle(el);
    if (style.textTransform === 'uppercase' || el.closest('.chip, .badge, .chl')) continue;
    minFont = Math.min(minFont, parseFloat(style.fontSize));
  }
  const result = { fill: +(area.width / innerWidth).toFixed(3), panels, minFont };
  if (columns.length) result.columns = columns;
  if (dialog) { const r = dialog.getBoundingClientRect(); result.dialog = { w: +(r.width / innerWidth).toFixed(3) }; }
  return result;
};

const browser = await chromium.launch();
const layout = {};
async function run(width, height, only) {
  const page = await browser.newPage({ viewport: { width, height } });
  await page.goto(`${mockup}#library`); await page.waitForTimeout(500);
  const shot = async (name) => { if (only && !only.has(name)) return; await page.waitForTimeout(150); layout[`${name}-${width}`] = await page.evaluate(measure); };
  const hash = (v) => page.evaluate((view) => { go(view); }, v);
  await shot('library');
  await page.click('[data-act=dlg][data-d=create]'); await shot('library-create'); await page.keyboard.press('Escape');
  await page.click('[data-act=dlg][data-d=import]'); await shot('library-import'); await page.keyboard.press('Escape');
  await page.click('[data-act=open][data-id=lr1]'); await shot('editor-chapter1');
  await page.click('[data-act=chsel][data-i="1"]'); await page.click('#canvas .blk[data-t=exercise] .ex b'); await shot('editor-exercise-selected');
  await page.click('#canvas .blk[data-t=video] .vid'); await shot('editor-video-selected');
  await page.click('[data-act=chsel][data-i="2"]'); await shot('editor-chapter3');
  await page.click('.ins button >> nth=1', { force: true }); await shot('editor-gallery'); await page.keyboard.press('Escape');
  await page.click('[data-act=gal][data-at]:visible >> nth=-1'); await page.click('[data-act=galtab][data-t=tpl]'); await shot('editor-templates'); await page.keyboard.press('Escape');
  await page.click('[data-act=ptab][data-p=read]'); await shot('editor-settings-reading');
  await page.click('[data-act=ptab][data-p=look]'); await shot('editor-settings-look');
  await page.click('[data-act=dev][data-d=phone]'); await shot('editor-phone'); await page.click('[data-act=dev][data-d=desktop]');
  for (const d of ['publish', 'translations', 'access', 'collab', 'exchange', 'usedin']) {
    await page.evaluate((name) => { ACT.dlg({ dataset: { d: name } }); }, d); await shot(`dialog-${d}`); await page.keyboard.press('Escape');
  }
  // The "photos" screens use the same layout as the screens without pictures; their geometry is taken from the screens with the same name.
  await page.evaluate(() => {
    const c = document.createElement('canvas'); c.width = 640; c.height = 360; const x = c.getContext('2d'); x.fillStyle = '#4f46e5'; x.fillRect(0, 0, 640, 360);
    const u = c.toDataURL('image/jpeg', 0.8); const ch = S.doc.chapters[0];
    ch.blocks.splice(2, 0, nbWith('image', { src: u, alt: 'Строительная площадка', cap: 'Площадка' }), nbWith('gallery', { items: [{ alt: 'Фото 1', cap: 'Вход', src: u }, { alt: 'Фото 2', cap: 'Склад', src: u }] }));
    S.ui.ch = 0; S.ui.sel = null; render();
  });
  await page.click('#canvas .blk[data-t=image] figure'); await shot('editor-photos');
  await hash('preview'); await shot('preview-photos');
  await page.click('[data-act=pth][data-m=dark]'); await shot('preview-dark'); await page.click('[data-act=pth][data-m=light]');
  await page.click('[data-act=dev][data-d=phone]'); await shot('preview-phone'); await page.click('[data-act=dev][data-d=desktop]');
  await hash('reader'); await shot('reader-chapter1');
  await page.click('[data-act=rfin]'); await page.click('.rch[data-i="1"]'); await shot('reader-chapter2-locked');
  await page.click('[data-act=rpanel][data-p=prefs]'); await shot('reader-prefs'); await page.click('[data-act=rpanel][data-p=prefs]');
  await hash('analytics'); await shot('analytics');
  await hash('org'); await shot('org-settings');
  await page.close();
}
for (const [w, h] of sizes) await run(w, h);
for (const [w, h] of extraWidths) await run(w, h, keyScreens);
await browser.close();
const sorted = Object.fromEntries(Object.entries(layout).sort(([a], [b]) => a.localeCompare(b)));
writeFileSync(`${dir}longread-layout.json`, `${JSON.stringify(sorted, null, 2)}\n`);
console.log(`${Object.keys(sorted).length} entries written`);
