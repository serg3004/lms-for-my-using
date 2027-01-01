// A change of the API that breaks a site already open (or saved for work without internet) fails the check
// (plan 28.19): the committed contract is compared with the one of the base branch. A break made on purpose is
// listed with its reason in apps/api/openapi/breaking-allowed.json.
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const CONTRACT = 'apps/api/openapi/contract.json';
const ALLOWED = 'apps/api/openapi/breaking-allowed.json';
const METHODS = ['get', 'post', 'put', 'patch', 'delete'];

const required = (schema) => new Set(schema?.required ?? []);
const properties = (schema) => Object.entries(schema?.properties ?? {});

/** What the server answers may gain fields but must keep every field an old client reads, with its type. */
function answerBreaks(before, after, where) {
  if (!before || !after) return before ? [`${where}: the answer is no longer described`] : [];
  if (before.type !== after.type) return [`${where}: type ${before.type} became ${after.type}`];
  if (!before.nullable && after.nullable) return [`${where}: may now be null`];
  if (before.items) return answerBreaks(before.items, after.items, `${where}[]`);
  return properties(before).flatMap(([name, schema]) => {
    if (!after.properties?.[name]) return [`${where}.${name}: removed from the answer`];
    const optional = required(before).has(name) && !required(after).has(name) ? [`${where}.${name}: may now be missing`] : [];
    return [...optional, ...answerBreaks(schema, after.properties[name], `${where}.${name}`)];
  });
}

/** What the client sends may gain optional fields, but everything it already sends must still be accepted. */
function requestBreaks(before, after, where) {
  if (!after) return [];
  if (!before) return [...required(after)].map((name) => `${where}.${name}: newly required`);
  if (before.type !== after.type) return [`${where}: type ${before.type} became ${after.type}`];
  const narrowed = (before.enum ?? []).filter((value) => after.enum && !after.enum.includes(value)).map((value) => `${where}: value ${value} no longer accepted`);
  if (before.items) return [...narrowed, ...requestBreaks(before.items, after.items, `${where}[]`)];
  const added = [...required(after)].filter((name) => !required(before).has(name)).map((name) => `${where}.${name}: newly required`);
  const inside = properties(before).flatMap(([name, schema]) => (after.properties?.[name]
    ? requestBreaks(schema, after.properties[name], `${where}.${name}`)
    : after.additionalProperties === false ? [`${where}.${name}: no longer accepted`] : []));
  return [...narrowed, ...added, ...inside];
}

const body = (holder) => holder?.content?.['application/json']?.schema;

function parameterBreaks(before, after, where) {
  const key = (parameter) => `${parameter.in} ${parameter.name}`;
  const old = new Map((before.parameters ?? []).map((parameter) => [key(parameter), parameter]));
  return (after.parameters ?? []).flatMap((parameter) => {
    const previous = old.get(key(parameter));
    if (parameter.required && !previous?.required) return [`${where} ${key(parameter)}: newly required`];
    return previous ? requestBreaks(previous.schema, parameter.schema, `${where} ${key(parameter)}`) : [];
  });
}

function operationBreaks(before, after, where) {
  const answers = Object.entries(before.responses ?? {}).filter(([status]) => status.startsWith('2'))
    .flatMap(([status, response]) => (after.responses?.[status]
      ? answerBreaks(body(response), body(after.responses[status]), `${where} → ${status}`)
      : [`${where}: answer ${status} removed`]));
  return [...parameterBreaks(before, after, where), ...requestBreaks(body(before.requestBody), body(after.requestBody), `${where} body`), ...answers];
}

export function breakingChanges(before, after) {
  return Object.entries(before.paths).flatMap(([path, item]) => METHODS.filter((method) => item[method]).flatMap((method) => {
    const where = `${method.toUpperCase()} ${path}`;
    const next = after.paths[path]?.[method];
    return next ? operationBreaks(item[method], next, where) : [`${where}: removed`];
  }));
}

/** The base branch of a pull request on CI, `main` on a developer's machine. */
function baseRef(env) {
  if (env.GITHUB_EVENT_PATH) {
    const sha = JSON.parse(readFileSync(env.GITHUB_EVENT_PATH, 'utf8')).pull_request?.base?.sha;
    if (sha) return sha;
  }
  return 'origin/main';
}

function contractAt(root, ref) {
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'], maxBuffer: 64 * 1024 * 1024 });
  git('rev-parse', '--verify', `${ref}^{commit}`);
  try {
    return JSON.parse(git('show', `${ref}:${CONTRACT}`));
  } catch {
    return null; // The base branch has no contract yet: nothing to compare with.
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = fileURLToPath(new URL('..', import.meta.url));
  const ref = baseRef(process.env);
  let before;
  try {
    before = contractAt(root, ref);
  } catch {
    // Without the base commit (a shallow checkout outside a pull request) there is nothing to compare with.
    if (process.env.GITHUB_EVENT_NAME === 'pull_request') throw new Error(`API contract: the base commit ${ref} is not in the checkout`);
    before = null;
  }
  const after = JSON.parse(readFileSync(new URL(`../${CONTRACT}`, import.meta.url), 'utf8'));
  const allowed = JSON.parse(readFileSync(new URL(`../${ALLOWED}`, import.meta.url), 'utf8'));
  const found = before ? breakingChanges(before, after).filter((change) => !allowed.some((entry) => entry.change === change && entry.reason)) : [];
  if (found.length > 0) {
    console.error(`API changes that break an already opened site:\n${found.join('\n')}\nKeep the old shape, or list the change with its reason in ${ALLOWED}.`);
    process.exit(1);
  }
  console.log(before ? `API contract: no breaking changes against ${ref}.` : 'API contract: nothing to compare with yet.');
}
