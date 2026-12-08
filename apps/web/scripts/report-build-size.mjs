import { createHash } from 'node:crypto';
import { readFile, readdir } from 'node:fs/promises';
import { extname, join, relative, resolve, sep } from 'node:path';
import { pathToFileURL } from 'node:url';

const screens = {
  login: ['src/app/LoginPage.tsx'],
  materials: ['src/app/LearnerMaterialsPage.tsx'],
  reader: ['src/app/LearnerLongreadPage.tsx', 'src/features/longread-reader/LongreadLessonReader.tsx'],
};

const assetKinds = ['CSS', 'JavaScript'];
const kindsByExtension = new Map([['.css', 'CSS'], ['.js', 'JavaScript'], ['.cjs', 'JavaScript'], ['.mjs', 'JavaScript']]);
const assetKind = (file) => kindsByExtension.get(extname(file));
const logicalFilename = (file) => file.replace(/-[\w-]{8}(?=\.(?:css|[cm]?js)$)/, '');

function initialAssets(manifest, entries, shellAssets) {
  const pending = ['index.html', ...entries];
  const visited = new Set();
  const files = new Set(shellAssets);
  for (const key of pending) {
    if (visited.has(key)) continue;
    visited.add(key);
    const entry = manifest[key];
    if (!entry) throw new Error(`VITE_MANIFEST_ENTRY_NOT_FOUND: ${key}`);
    files.add(entry.file);
    for (const file of entry.css ?? []) files.add(file);
    pending.push(...(entry.imports ?? []));
  }
  return files;
}

function sumAssets(assets) {
  const totals = { CSS: 0, JavaScript: 0 };
  for (const { kind, bytes } of assets) totals[kind] += bytes;
  return totals;
}

export async function readBuild(directory) {
  const root = resolve(directory);
  const [manifestText, html, entries] = await Promise.all([
    readFile(join(root, 'offline-assets.json'), 'utf8'),
    readFile(join(root, 'index.html'), 'utf8'),
    readdir(root, { withFileTypes: true, recursive: true }),
  ]);
  const manifest = JSON.parse(manifestText);
  const generated = new Set(Object.values(manifest).flatMap(({ file, css = [] }) => [file, ...css]));
  const assets = new Map(await Promise.all(entries
    .filter((entry) => entry.isFile() && assetKind(entry.name))
    .map(async ({ name, parentPath }) => {
      const fullPath = join(parentPath, name);
      const file = relative(root, fullPath).split(sep).join('/');
      const content = await readFile(fullPath);
      return [file, {
        file,
        logicalFile: generated.has(file) ? logicalFilename(file) : file,
        kind: assetKind(file),
        bytes: content.length,
        digest: createHash('sha256').update(content).digest('hex'),
      }];
    })));
  const shellAssets = Array.from(html.matchAll(/<(?:script|link)\b[^>]*?\s(?:src|href)=["']\/?([^"'?#]+)["']/gi),
    ([, file]) => file).filter((file) => assets.has(file));

  const initial = Object.fromEntries(Object.entries(screens).map(([screen, roots]) => [
    screen,
    sumAssets(Array.from(initialAssets(manifest, roots, shellAssets), (file) => {
      const asset = assets.get(file);
      if (!asset) throw new Error(`VITE_BUILD_ASSET_NOT_FOUND: ${file}`);
      return asset;
    })),
  ]));
  return { assets, totals: sumAssets(assets.values()), initial };
}

export function assetChanges(before, after) {
  const unmatchedBefore = new Map([...before.assets].sort());
  const unmatchedAfter = new Map([...after.assets].sort());
  const changes = [];
  const assetKeys = [
    (asset) => asset.file,
    (asset) => asset.logicalFile,
    (asset) => `${asset.kind}:${asset.digest}`,
  ];
  for (const key of assetKeys) {
    const oldByKey = Map.groupBy(unmatchedBefore.values(), key);
    for (const next of unmatchedAfter.values()) {
      const old = oldByKey.get(key(next))?.shift();
      if (!old) continue;
      unmatchedBefore.delete(old.file);
      unmatchedAfter.delete(next.file);
      if (old.bytes !== next.bytes || old.logicalFile !== next.logicalFile) changes.push([old, next]);
    }
  }
  return changes.concat(
    Array.from(unmatchedBefore.values(), (asset) => [asset, undefined]),
    Array.from(unmatchedAfter.values(), (asset) => [undefined, asset]),
  ).sort((left, right) => delta(right) - delta(left));
}

const delta = ([before, after]) => (after?.bytes ?? 0) - (before?.bytes ?? 0);
const signed = (bytes) => bytes > 0 ? `+${bytes}` : String(bytes);
const escapeCell = (value) => value.replaceAll('|', '&#124;').replaceAll('`', '&#96;').replaceAll('<', '&lt;').replaceAll('\n', ' ');

const copy = {
  RU: {
    title: 'Размер web-сборки',
    basis: 'Без сжатия, в байтах. Для начальной загрузки учтены оболочка, код экрана и их статические зависимости.',
    scope: 'Область', type: 'Тип', before: 'Эталон', after: 'Коммит PR', change: 'Разница',
    all: 'Вся сборка', login: 'Вход', materials: 'Список материалов', reader: 'Читатель',
    assets: 'Изменения файлов', empty: 'Размеры и логические имена ресурсов совпадают с эталоном.',
  },
  EN: {
    title: 'Web build size',
    basis: 'Uncompressed bytes. Initial loads include the application shell, screen code and their static dependencies.',
    scope: 'Scope', type: 'Type', before: 'Baseline', after: 'PR commit', change: 'Delta',
    all: 'Full build', login: 'Sign-in', materials: 'Materials list', reader: 'Reader',
    assets: 'File changes', empty: 'Asset sizes and logical names match the baseline.',
  },
  KK: {
    title: 'Web жинағының көлемі',
    basis: 'Сығылмаған байттар. Бастапқы жүктеуге қолданба қабығы, экран коды және олардың статикалық тәуелділіктері кіреді.',
    scope: 'Ауқым', type: 'Түрі', before: 'Эталон', after: 'PR коммиті', change: 'Айырма',
    all: 'Толық жинақ', login: 'Кіру', materials: 'Материалдар тізімі', reader: 'Оқу экраны',
    assets: 'Файл өзгерістері', empty: 'Ресурстардың көлемдері мен логикалық атаулары эталонға сәйкес келеді.',
  },
  ZH: {
    title: 'Web 构建大小',
    basis: '以未压缩字节计。初始加载包含应用外壳、页面代码及其静态依赖。',
    scope: '范围', type: '类型', before: '基准', after: 'PR 提交', change: '差值',
    all: '完整构建', login: '登录页', materials: '资料列表', reader: '阅读器',
    assets: '文件变化', empty: '资源大小和逻辑名称与基准一致。',
  },
};

export function renderReport(before, after, revisions = []) {
  const tables = Object.entries(copy).map(([language, labels]) => {
    const rows = [[labels.all, before.totals, after.totals],
      ...Object.keys(screens).map((key) => [labels[key], before.initial[key], after.initial[key]])];
    const table = [
      labels.basis, '',
      `| ${labels.scope} | ${labels.type} | ${labels.before} | ${labels.after} | ${labels.change} |`,
      '| --- | --- | ---: | ---: | ---: |',
      ...rows.flatMap(([name, old, next]) => assetKinds.map((kind) =>
        `| ${name} | ${kind} | ${old[kind]} | ${next[kind]} | ${signed(next[kind] - old[kind])} |`)),
    ].join('\n');
    if (language === 'RU') return `## ${labels.title}\n\n${table}`;
    return `<details><summary>${language} · ${labels.title}</summary>\n\n${table}\n\n</details>`;
  });
  const translated = (key) => Object.values(copy).map((labels) => labels[key]).join(' / ');
  const changes = assetChanges(before, after);
  const assets = changes.length ? [
    `| ${translated('before')} | ${translated('after')} | ${translated('change')} |`,
    '| --- | --- | ---: |',
    ...changes.map(([old, next]) =>
      `| ${formatAsset(old)} | ${formatAsset(next)} | ${signed(delta([old, next]))} |`),
  ].join('\n') : translated('empty');
  const revisionLine = revisions.length ? `\n\n<code>${revisions[0]}</code> → <code>${revisions[1]}</code>` : '';
  return `${tables.join('\n\n')}${revisionLine}\n\n### ${translated('assets')}\n\n${assets}\n`;
}

function formatAsset(asset) {
  return asset ? `<code>${escapeCell(asset.file)}</code> (${asset.bytes})` : '—';
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [, , baseDir, headDir, ...revisions] = process.argv;
  const [before, after] = await Promise.all([readBuild(baseDir), readBuild(headDir)]);
  process.stdout.write(renderReport(before, after, revisions));
}
