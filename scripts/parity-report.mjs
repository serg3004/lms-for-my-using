// «Сверка с эталоном» (plan 28, step 28.0): the report page and the list of known gaps of apps/e2e/parity-tests.
//   node scripts/parity-report.mjs            writes PARITY_REPORT.md from data/known-gaps.json
//   node scripts/parity-report.mjs --check    fails when PARITY_REPORT.md is not what known-gaps.json gives (CI)
//   node scripts/parity-report.mjs --merge    writes known-gaps.json from the last run (.results/), then the report
//   node scripts/parity-report.mjs --update   runs the whole comparison (without failing on gaps) and then --merge
//   node scripts/parity-report.mjs --live     prints the report of the last run (.results/) to the standard output (CI step summary)
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const parity = fileURLToPath(new URL('../apps/e2e/parity-tests/', import.meta.url));
const referenceDir = fileURLToPath(new URL('../apps/e2e/mockup-reference/admin-app/', import.meta.url));
const knownFile = `${parity}data/known-gaps.json`;
const reportFile = `${parity}PARITY_REPORT.md`;
const readJson = (file) => JSON.parse(readFileSync(file, 'utf8'));

const sizes = [1366, 1920, 390];
const modes = ['light', 'dark', 'contrast', 'auto'];
const languages = ['ru', 'en', 'kk', 'zh'];
const roles = ['admin', 'manager', 'instructor', 'mentor', 'learner'];
const roleNames = { admin: 'админ', manager: 'руков.', instructor: 'инстр.', mentor: 'наст.', learner: 'ученик' };

export function expectedKeys(screens) {
  const keys = [];
  for (const screen of screens) {
    const id = screen.id;
    if (screen.kind === 'view') {
      keys.push(`composition/${id}`);
      for (const language of languages) keys.push(`languages/${id}/${language}`);
      for (const size of sizes) for (const mode of modes) keys.push(`appearance/${id}/${size}/${mode}`);
      for (const role of roles) keys.push(`menu/${id}/${role}`, `access/${id}/${role}`);
    } else {
      const prefix = screen.kind === 'dialog' ? 'dialogs' : 'studio';
      keys.push(`${prefix}/${id}`);
      for (const size of sizes) for (const mode of modes) keys.push(`${prefix}-look/${id}/${size}/${mode}`);
    }
  }

  return keys;
}

const mark = (result) => (!result ? '⚪' : result.gaps.length ? '🔴' : '🟢');
const cell = (results, keys) => keys.map((key) => mark(results[key])).join('');
const bad = (results, keys) => keys.some((key) => results[key]?.gaps.length);

export function buildReport(results, catalog, steps) {
  const view = catalog.screens.filter((screen) => screen.kind === 'view');
  const dialog = catalog.screens.filter((screen) => screen.kind === 'dialog');
  const studio = catalog.screens.filter((screen) => screen.kind === 'studio');
  const step = (id) => steps[id] ?? '—';
  const lines = [
    '# Сверка с эталоном: отчёт',
    '',
    `Файл создаётся командой \`pnpm parity:update\` (шаг 28.0 плана \`docs/product/future/ADMIN_PARITY_PLAN.md\`) из \`apps/e2e/parity-tests/data/known-gaps.json\`, руками не правится. Эталон: артефакт «Управление обучением», версия ${catalog.version}, папка \`apps/e2e/mockup-reference/admin-app/\`. Приложение: организация \`learnspace-demo\`, данные \`admin:mockup-seed\`, время зафиксировано на ${catalog.fixedTime}.`,
    '',
    '🟢 совпало · 🔴 расхождение (в колонке «Шаг» написано, какой шаг плана его закроет) · ⚪ в этом прогоне не проверялось. Четыре значка подряд в колонках размеров: светлая, тёмная, «Для слабовидящих», «Как на компьютере». Четыре значка в «Языки»: RU, EN, KK, ZH. Пять значков в «Роли»: администратор, руководитель, инструктор, наставник, ученик (страница открывается так же, как в эталоне, и пункт меню есть там, где он есть в эталоне; владелец аккаунта в приложении = администратор).',
    '',
    'Прогон в CI падает на любое новое расхождение и на расхождение, которое исправили, но не убрали из списка: список должен уменьшаться вместе с работой. После каждого шага плана: `pnpm parity:update` и коммит.',
    '',
  ];
  const all = expectedKeys(catalog.screens);
  const red = all.filter((key) => results[key]?.gaps.length).length;
  lines.push('## Итог', '', `Проверок: ${all.length}. Красных: ${red}. Зелёных: ${all.filter((key) => results[key] && !results[key].gaps.length).length}. Не проверено: ${all.filter((key) => !results[key]).length}.`, '');
  const checks = [['Состав экранов', 'composition/'], ['Вид экранов (размер × режим темы)', 'appearance/'], ['Языки', 'languages/'], ['Пункты меню по ролям', 'menu/'], ['Доступ к страницам по ролям', 'access/'], ['Окна: вход и состав', 'dialogs/'], ['Окна: вид (размер × режим темы)', 'dialogs-look/'], ['Студия', 'studio']];
  lines.push('| Проверка | Строк | Красных |', '|---|---|---|');
  for (const [name, prefix] of checks) {
    const keys = all.filter((key) => key.startsWith(prefix));
    lines.push(`| ${name} | ${keys.length} | ${keys.filter((key) => results[key]?.gaps.length).length} |`);
  }
  lines.push('', `## Экраны (${view.length})`, '', '| Экран | Шаг | Состав | 1366 | 1920 | 390 | Языки | Роли |', '|---|---|---|---|---|---|---|---|');
  for (const screen of view) {
    const id = screen.id;
    const composition = results[`composition/${id}`];
    const found = composition?.total === undefined ? '' : ` ${composition.total - composition.gaps.length}/${composition.total}`;
    const sizesCell = sizes.map((size) => cell(results, modes.map((mode) => `appearance/${id}/${size}/${mode}`)));
    const roleMarks = roles.map((role) => (bad(results, [`menu/${id}/${role}`, `access/${id}/${role}`]) ? '🔴' : results[`access/${id}/${role}`] ? '🟢' : '⚪')).join('');
    lines.push(`| \`${id}\` ${screen.title} | ${step(id)} | ${mark(composition)}${found} | ${sizesCell.join(' | ')} | ${cell(results, languages.map((language) => `languages/${id}/${language}`))} | ${roleMarks} |`);
  }
  const windowRows = (screens, prefix, label) => {
    lines.push('', `## ${label} (${screens.length})`, '', '| Окно | Шаг | Вход и состав | 1366 | 1920 | 390 |', '|---|---|---|---|---|---|');
    for (const screen of screens) {
      const id = screen.id;
      const main = results[`${prefix}/${id}`];
      const first = main?.gaps[0] ?? '';
      const entry = /^(нет входа|нет кнопки|окно не открылось|страница)/.test(first) ? `🔴 ${first}` : `${mark(main)}${main?.total === undefined ? '' : ` ${main.total - main.gaps.length}/${main.total}`}`;
      const sizesCell = sizes.map((size) => cell(results, modes.map((mode) => `${prefix}-look/${id}/${size}/${mode}`)));
      lines.push(`| \`${id}\` ${screen.title} | ${step(id)} | ${entry} | ${sizesCell.join(' | ')} |`);
    }
  };
  windowRows(dialog, 'dialogs', 'Окна');
  windowRows(studio, 'studio', 'Экраны студии');
  lines.push('', '## Что именно не совпало', '');
  for (const screen of [...view, ...dialog]) {
    const main = results[screen.kind === 'view' ? `composition/${screen.id}` : `dialogs/${screen.id}`];
    if (main?.gaps.length) lines.push(`<details><summary><code>${screen.id}</code> ${screen.title}: не найдено ${main.gaps.length}${main.total ? ` из ${main.total}` : ''}</summary>`, '', ...main.gaps.map((gap) => `- ${gap.replace(/[<>|]/g, ' ')}`), '', '</details>', '');
  }
  const wording = { 'тема не применилась': 0, 'горизонтальная прокрутка': 0, 'шрифт мельче, чем в эталоне': 0, 'контраст хуже, чем в эталоне': 0, 'картинка расходится с эталоном': 0 };
  for (const key of all.filter((item) => /^(appearance|dialogs-look)\//.test(item))) for (const gap of results[key]?.gaps ?? []) if (gap in wording) wording[gap] += 1;
  lines.push('## Вид: что чаще всего расходится', '', '| Причина | Ячеек (экран или окно × размер × режим) |', '|---|---|', ...Object.entries(wording).map(([name, count]) => `| ${name} | ${count} |`), '');

  return `${lines.join('\n').replace(/\n{3,}/g, '\n\n')}\n`;
}

function load() {
  const catalog = readJson(`${referenceDir}screens.json`);
  const steps = readJson(`${parity}data/steps.json`);

  return { catalog, steps };
}

function readResults() {
  const dir = `${parity}.results/`;
  if (!existsSync(dir)) throw new Error('Нет папки .results: сначала запустите pnpm parity:update');
  const results = {};
  for (const file of readdirSync(dir).filter((name) => name.endsWith('.json'))) {
    const { key, ...rest } = readJson(dir + file);
    results[key] = rest;
  }

  return results;
}

const compact = (results) => {
  const rows = Object.keys(results).sort().map((key) => `${JSON.stringify(key)}:${JSON.stringify(results[key])}`);

  return `{"results":{\n${rows.join(',\n')}\n}}\n`;
};

const mode = process.argv[2];
const { catalog, steps } = load();
if (mode === '--update') {
  rmSync(`${parity}.results`, { recursive: true, force: true });
  const run = spawnSync('pnpm', ['test:parity'], { stdio: 'inherit', env: { ...process.env, PARITY_UPDATE: '1' } });
  if (run.status !== 0) process.exit(run.status ?? 1);
}
if (mode === '--merge' || mode === '--update') {
  const results = readResults();
  const missing = expectedKeys(catalog.screens).filter((key) => !results[key]);
  if (missing.length) throw new Error(`В прогоне нет ${missing.length} проверок, например ${missing.slice(0, 3).join(', ')}: запишите полный прогон`);
  writeFileSync(knownFile, compact(results));
}
if (mode === '--live') {
  process.stdout.write(buildReport(readResults(), catalog, steps));
} else {
  const report = buildReport(readJson(knownFile).results, catalog, steps);
  if (mode === '--check') {
    if (!existsSync(reportFile) || readFileSync(reportFile, 'utf8') !== report) {
      console.error('PARITY_REPORT.md не совпадает с known-gaps.json: запустите pnpm parity:report и сделайте коммит');
      process.exit(1);
    }
    console.log('PARITY_REPORT.md совпадает с known-gaps.json');
  } else {
    writeFileSync(reportFile, report);
    console.log(`Записано ${reportFile}`);
  }
}
