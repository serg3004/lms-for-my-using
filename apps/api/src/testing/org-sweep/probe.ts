import { correct, OPTIONAL_REFERENCES, referenceValue, type Detail, type Ids } from './body.js';
import { tablesOfField, tablesOfParam } from './identifiers.js';
import { MARK, type Organizations } from './organizations.js';
import { paramChoices, type Rows } from './records.js';
import type { Route } from './routes.js';

export type Call = { route: Route; url: string; body?: unknown; status: number; code: string | undefined; leak: string | undefined };
export type World = {
  base: string;
  /** The test's own HTTP client. */
  http: (address: string, init: RequestInit) => Promise<Response>;
  role: string;
  userId: string;
  token: string;
  organizations: Organizations;
  /** The records of every table: of the victim, and of the organization whose person is asking. */
  victimRows: Rows;
  ownRows: Rows;
};

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;
/** Filters worth repeating for every role; the administrator tries them all. */
const COMMON_FILTERS = ['userId', 'learnerId', 'courseId', 'departmentId', 'groupId', 'organizationId', 'ids'];
const ALL_FILTERS = [...OPTIONAL_REFERENCES, 'organizationId', 'targetId', 'actorId'];

async function textOf(response: Response): Promise<string> {
  const type = response.headers.get('content-type') ?? '';
  if (!type.includes('spreadsheetml')) return response.text();
  const { default: ExcelJS } = await import('exceljs');
  const book = new ExcelJS.Workbook();
  await book.xlsx.load(Buffer.from(await response.arrayBuffer()) as never);
  const cells: string[] = [];
  book.eachSheet((sheet) => sheet.eachRow((row) => row.eachCell((cell) => cells.push(cell.text))));
  return cells.join('\n');
}

/**
 * Something of the victim in an answer: a marked word, or an identifier the request did not carry itself. The journal
 * keeps what was asked (the filters of an export, for one), so there an identifier the sweep sent earlier comes back
 * as the attacker's own record; only the victim's words count.
 */
function leaked(world: World, answer: string, sent: string, journal: boolean): string | undefined {
  if (answer.includes(MARK)) return `текст «${answer.slice(Math.max(answer.indexOf(MARK) - 80, 0), answer.indexOf(MARK) + 60)}»`;
  if (journal) return undefined;
  const known = new Set(sent.match(UUID) ?? []);
  return (answer.match(UUID) ?? []).find((id) => world.organizations.victimIds.has(id) && !known.has(id));
}

async function send(world: World, route: Route, url: string, body: unknown): Promise<Call & { details: Detail[] }> {
  const response = await world.http(`${world.base}${url}`, {
    method: route.method,
    headers: { authorization: `Bearer ${world.token}`, ...(body === undefined ? {} : { 'content-type': 'application/json' }) },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    signal: AbortSignal.timeout(20_000),
  });
  const answer = await textOf(response);
  let error: { code?: string; details?: Detail[] } = {};
  try { error = (JSON.parse(answer) as { error?: typeof error }).error ?? {}; } catch { /* a file */ }
  return { route, url, body, status: response.status, code: error.code, details: error.details ?? [], leak: response.ok ? leaked(world, answer, `${url} ${JSON.stringify(body ?? '')}`, route.path.startsWith('/audit-log')) : undefined };
}

type Choice = { params: Map<string, string>; bodyIds: Ids; variant: number; bodyTables: string[] };

function address(route: Route, choice: Choice, query: Record<string, unknown>) {
  const search = new URLSearchParams(Object.entries(query).map(([name, value]) => [name, Array.isArray(value) ? value.join(',') : String(value)])).toString();
  return `/api/v1${route.path.replace(/:(\w+)/g, (_, name: string) => choice.params.get(name) ?? 'none')}${search ? `?${search}` : ''}`;
}

/** Sends the request, correcting the body (or, without one, the query) until validation lets it through. */
async function insist(world: World, route: Route, choice: Choice, start: Record<string, unknown> = {}) {
  const given = structuredClone(start);
  const withBody = route.method !== 'GET' && route.method !== 'DELETE';
  const once = () => send(world, route, address(route, choice, withBody ? {} : given), withBody ? given : undefined);
  let call = await once();
  for (let round = 0; round < 8 && call.code === 'VALIDATION_ERROR'; round += 1) {
    if (!correct(given, call.details, { ids: choice.bodyIds, variant: choice.variant, fallback: choice.bodyTables })) break;
    call = await once();
  }
  return { call, given };
}

const idsOf = (rows: Rows): Ids => (table) => rows.get(table)?.[0]?.['id'] as string | undefined;
const tablesOfPath = (world: World, route: Route) => tablesOfParam(route.path, 'id', (table) => world.ownRows.has(table));
const choicesOf = (world: World, route: Route, rows: Rows) => paramChoices(route, rows, world.userId, 0);

/** The victim's records asked for by address: the whole chain of the victim, and the own parent with the victim's child. */
export async function probeAddress(world: World, route: Route): Promise<Call[]> {
  const theirs = choicesOf(world, route, world.victimRows);
  const mine = choicesOf(world, route, world.ownRows);
  const last = route.params[route.params.length - 1]!;
  const mixed = route.params.length > 1 ? theirs.map((params, index) => new Map([...mine[index % mine.length]!, [last, params.get(last)!]])) : [];
  const calls: Call[] = [];
  for (const [variant, params] of [...theirs, ...mixed].entries()) {
    calls.push((await insist(world, route, { params, bodyIds: idsOf(world.ownRows), variant, bodyTables: tablesOfPath(world, route) })).call);
  }
  return calls;
}

/** The own address, with the victim's records named in the body. */
export async function probeBody(world: World, route: Route): Promise<Call[]> {
  if (route.method === 'GET' || route.method === 'DELETE') return [];
  const calls: Call[] = [];
  const params = choicesOf(world, route, world.ownRows)[0]!;
  const fallback = tablesOfPath(world, route);
  const theirs = idsOf(world.victimRows);
  const extras = Object.fromEntries(OPTIONAL_REFERENCES.map((name) => [name, referenceValue(name, theirs, 0, fallback)]).filter(([, value]) => value !== undefined));
  for (let variant = 0; variant < (world.role === 'admin' ? 3 : 1); variant += 1) {
    const choice = { params, bodyIds: theirs, variant, bodyTables: fallback };
    const first = await insist(world, route, choice);
    calls.push(first.call);
    calls.push((await insist(world, route, choice, { ...first.given, ...extras })).call);
    const named = Object.keys(first.given).flatMap((key) => (/Ids?$|^ids$/.test(key) ? tablesOfField(key) : []));
    if (named.length < 2 && !('ids' in first.given) && !('parentId' in first.given)) break;
  }
  return calls;
}

/** Lists and reports asked to filter by the victim's records. */
export async function probeQuery(world: World, route: Route): Promise<Call[]> {
  if (route.method !== 'GET') return [];
  const choice = { params: choicesOf(world, route, world.ownRows)[0]!, bodyIds: idsOf(world.ownRows), variant: 0, bodyTables: [] };
  const plain = await insist(world, route, choice);
  const calls = [plain.call];
  for (const name of world.role === 'admin' ? ALL_FILTERS : COMMON_FILTERS) {
    const value = referenceValue(name, idsOf(world.victimRows), 0, tablesOfPath(world, route));
    if (value !== undefined) calls.push((await insist(world, route, choice, { ...plain.given, [name]: value })).call);
  }
  return calls;
}

/** True when the record was found and the request read: whatever was refused after that is a rule, not a miss. */
export const wasTried = (call: Call) => call.status < 500 && ![401, 404].includes(call.status) && call.code !== 'VALIDATION_ERROR';

/** The control: the same request for the own records of the person, the `nth` of each kind. */
export async function probeOwn(world: World, route: Route, nth: number): Promise<Call[]> {
  const calls: Call[] = [];
  for (const [variant, params] of paramChoices(route, world.ownRows, world.userId, nth).entries()) {
    const { call } = await insist(world, route, { params, bodyIds: idsOf(world.ownRows), variant, bodyTables: tablesOfPath(world, route) });
    calls.push(call);
    if (wasTried(call)) break;
  }
  return calls;
}

/** False when the role is turned away at the door: the rights check answers before anything about a record is read. */
export async function mayUse(world: World, route: Route): Promise<boolean> {
  const params = new Map(route.params.map((name) => [name, '00000000-0000-4000-8000-000000000000']));
  const url = address(route, { params, bodyIds: () => undefined, variant: 0, bodyTables: [] }, {});
  const call = await send(world, route, url, route.method === 'GET' || route.method === 'DELETE' ? undefined : {});
  return call.status !== 403;
}
