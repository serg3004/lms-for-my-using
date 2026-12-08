import { createHash } from 'node:crypto';
import tseslint from 'typescript-eslint';

const SQL = 'unsafe-raw-sql';
const HTML = 'html-sanitization-bypass';
const URL = 'unchecked-server-url';

export const remediation = {
  [SQL]: {
    RU: 'Используйте Prisma ORM, параметризованный шаблон $queryRaw/$executeRaw или Prisma.sql.',
    EN: 'Use Prisma ORM, a parameterized $queryRaw/$executeRaw template, or Prisma.sql.',
    KK: 'Prisma ORM, параметрленген $queryRaw/$executeRaw үлгісін немесе Prisma.sql қолданыңыз.',
    ZH: '请使用 Prisma ORM、参数化的 $queryRaw/$executeRaw 模板或 Prisma.sql。',
  },
  [HTML]: {
    RU: 'Выводите текст через React или textContent. Для форматирования используйте descriptionRuns и richTextSchema.',
    EN: 'Render text through React or textContent. For rich text, use descriptionRuns and richTextSchema.',
    KK: 'Мәтінді React немесе textContent арқылы көрсетіңіз. Пішімделген мәтін үшін descriptionRuns және richTextSchema қолданыңыз.',
    ZH: '请通过 React 或 textContent 渲染文本。富文本请使用 descriptionRuns 和 richTextSchema。',
  },
  [URL]: {
    RU: 'Для пользовательских ссылок используйте fetchLinkPreview. Для фиксированных адресов передавайте литерал в fetch.',
    EN: 'Use fetchLinkPreview for user-supplied links. Pass a literal to fetch for fixed destinations.',
    KK: 'Пайдаланушы сілтемелері үшін fetchLinkPreview қолданыңыз. Тұрақты мекенжайды fetch функциясына литерал ретінде беріңіз.',
    ZH: '用户提供的链接请使用 fetchLinkPreview。固定地址请以字面量传给 fetch。',
  },
};

const sqlNames = new Set(['$queryRawUnsafe', '$executeRawUnsafe']);
const htmlNames = new Set([
  'outerHTML', 'insertAdjacentHTML', 'setHTMLUnsafe', 'parseHTMLUnsafe',
  'createContextualFragment', 'parseFromString', 'srcDoc', 'srcdoc',
]);
const nodeClients = new Set(['http', 'https', 'http2']);
const nodeMethods = new Set(['get', 'request', 'connect']);
const otherClients = new Set([
  'axios', '@nestjs/axios', 'undici', 'node-fetch', 'cross-fetch', 'got', 'ky', 'ofetch',
  'superagent', 'follow-redirects', 'request', 'needle',
]);

export function isTestOrFixturePath(path) {
  const segments = path.split('/');
  const basename = segments.pop() ?? '';
  return segments.some((segment) => ['test', 'tests', 'fixtures'].includes(segment))
    || /^(?:test|tests|fixtures)[.-]/.test(basename)
    || /\.(?:spec|test)\.[^.]+$/.test(basename);
}

function stringValue(node) {
  if (node?.type === 'Literal' && typeof node.value === 'string') return node.value;
  if (node?.type === 'TemplateLiteral' && node.expressions.length === 0) return node.quasis[0].value.cooked;
}

function propertyName(node) {
  const key = node.property ?? node.key ?? node.imported;
  return node.computed ? stringValue(key) : key?.name ?? stringValue(key);
}

function clientModule(node) {
  const value = stringValue(node)?.replace(/^node:/, '');
  if (nodeClients.has(value)) return value;
  const parts = value?.split('/') ?? [];
  const name = parts[0]?.startsWith('@') ? parts.slice(0, 2).join('/') : parts[0];
  if (otherClients.has(name)) return name;
}

function isFixedUrl(node) {
  const value = stringValue(node);
  return typeof value === 'string' && /^https?:\/\//i.test(value) && globalThis.URL.canParse(value);
}

function walk(node, keys, inspect, parent) {
  inspect(node, parent);
  for (const key of keys[node.type] ?? []) {
    const children = Array.isArray(node[key]) ? node[key] : [node[key]];
    for (const child of children) if (child) walk(child, keys, inspect, node);
  }
}

function importedFrom(variable, source, name) {
  return variable?.defs.some(({ type, node, parent }) => type === 'ImportBinding'
    && parent?.source?.value === source && propertyName(node) === name);
}

function isNodeRequest(variable) {
  return variable?.defs.some(({ type, node, parent }) => type === 'ImportBinding'
    && nodeClients.has(clientModule(parent?.source)) && nodeMethods.has(propertyName(node)));
}

function isDocument(node) {
  return node?.type === 'Identifier' ? node.name === 'document'
    : node?.type === 'MemberExpression' && propertyName(node) === 'document';
}

function isGlobalObject(node) {
  return node?.type === 'Identifier' && ['globalThis', 'global', 'self'].includes(node.name);
}

function isPrisma(node, bindings) {
  return node?.name === 'Prisma' || importedFrom(bindings.get(node), '@prisma/client', 'Prisma')
    || (node?.type === 'MemberExpression' && propertyName(node) === 'Prisma');
}

function useOf(node, parent) {
  return ((parent?.type === 'CallExpression' && parent.callee === node)
    || (parent?.type === 'AssignmentExpression' && parent.left === node)) ? parent : node;
}

export function scanDangerousConstructs({ path, content }) {
  const serverPath = /^(?:apps\/api|packages)\//.test(path);
  const server = serverPath && !isTestOrFixturePath(path);
  const application = serverPath || /^apps\/web\//.test(path);
  const candidates = /RawUnsafe|\braw\b/.test(content)
    || (application && /outerHTML|insertAdjacentHTML|setHTMLUnsafe|parseHTMLUnsafe|createContextualFragment|parseFromString|srcdoc|\bwriteln?\b/i.test(content))
    || (server && /fetch|https?|axios|undici|\bgot\b|\bky\b|ofetch|superagent|follow-redirects|\brequest\b|needle/i.test(content));
  if (!candidates) return [];

  const { ast, visitorKeys, scopeManager } = tseslint.parser.parseForESLint(content, { filePath: path });
  const bindings = new Map(scopeManager.scopes.flatMap((scope) =>
    scope.references.filter((ref) => ref.isValueReference).map((ref) => [ref.identifier, ref.resolved])));
  const findings = [];
  const add = (pattern, node) => findings.push({
    pattern,
    severity: 'blocking',
    path,
    line: node.loc.start.line,
    remediation: remediation[pattern],
    fingerprint: createHash('sha256').update(content.slice(...node.range)).digest('hex'),
  });
  const checkFetch = (node, parent) => {
    if (parent?.type === 'CallExpression' && parent.callee === node) {
      if (!isFixedUrl(parent.arguments[0])) add(URL, parent);
    } else {
      add(URL, node);
    }
  };

  walk(ast, visitorKeys, (node, parent) => {
    if (node.type === 'MemberExpression' || (node.type === 'Property' && parent?.type === 'ObjectPattern')) {
      const name = propertyName(node);
      const object = node.object;
      if (sqlNames.has(name) || (name === 'raw' && isPrisma(object, bindings))) add(SQL, useOf(node, parent));
      if (application && (htmlNames.has(name) || (object && ['write', 'writeln'].includes(name) && isDocument(object)))) add(HTML, useOf(node, parent));
      if (server && name === 'fetch' && isGlobalObject(object)) checkFetch(node, parent);
    }
    if (application && ((node.type === 'JSXAttribute' && node.name.name?.toLowerCase() === 'srcdoc')
      || (node.type === 'Property' && parent?.type === 'ObjectExpression' && propertyName(node)?.toLowerCase() === 'srcdoc')
      || (node.type === 'CallExpression' && propertyName(node.callee) === 'setAttribute'
        && stringValue(node.arguments[0])?.toLowerCase() === 'srcdoc'))) add(HTML, node);
    if (node.type === 'VariableDeclarator' || node.type === 'AssignmentExpression') {
      const pattern = node.id ?? node.left;
      const source = node.init ?? node.right;
      if (pattern.type === 'ObjectPattern') {
        const names = pattern.properties.map(propertyName);
        if (names.includes('raw') && isPrisma(source, bindings)) add(SQL, node);
        if (server && names.includes('fetch') && isGlobalObject(source)) add(URL, node);
        if (application && isDocument(source) && names.some((name) => ['write', 'writeln'].includes(name))) add(HTML, node);
      }
    }
    if (!server) return;
    if (node.type === 'Identifier' && bindings.has(node)) {
      const binding = bindings.get(node);
      if (node.name === 'fetch' && !binding) checkFetch(node, parent);
      if (isNodeRequest(binding)) add(URL, useOf(node, parent));
    }
    if (node.type === 'ImportDeclaration' && node.importKind !== 'type') {
      const client = clientModule(node.source);
      const runtimeImports = node.specifiers.filter((specifier) => specifier.importKind !== 'type');
      if (client && (runtimeImports.length > 0 || node.specifiers.length === 0)
        && (!nodeClients.has(client) || runtimeImports.some((specifier) => specifier.type !== 'ImportSpecifier'))) add(URL, node);
    }
    if (['ExportNamedDeclaration', 'ExportAllDeclaration'].includes(node.type)
      && node.exportKind !== 'type' && clientModule(node.source)) add(URL, node);
    if ((node.type === 'ImportExpression' && clientModule(node.source))
      || (node.type === 'TSImportEqualsDeclaration' && node.importKind !== 'type' && clientModule(node.moduleReference.expression))
      || (node.type === 'CallExpression' && node.callee.name === 'require' && clientModule(node.arguments[0]))) add(URL, node);
  });
  return findings;
}
