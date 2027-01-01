/// <reference types="jest" />

import { writeFileSync } from 'node:fs';
import { Readable } from 'node:stream';

import type { INestApplication } from '@nestjs/common';
import type { PrismaClient } from '@prisma/client';

import { ApiExceptionFilter } from '../common/filters/api-exception.filter.js';
import { fillEmptyTables } from '../testing/org-sweep/fill.js';
import { borrowedByAttacker, copyOrganization, crossOrganizationReferences, markVictim, removeOrganizations, victimWrites, watchVictim, type Organizations } from '../testing/org-sweep/organizations.js';
import { mayUse, probeAddress, probeBody, probeOwn, probeQuery, wasTried, type Call, type World } from '../testing/org-sweep/probe.js';
import { readRecords, seenBy } from '../testing/org-sweep/records.js';
import { apiRoutes, type Route } from '../testing/org-sweep/routes.js';
import { readSchema, type Schema } from '../testing/org-sweep/schema.js';
import { NOT_REACHABLE_ON_DEMO } from '../testing/org-sweep/unreached.js';
import { assertSafeTestDatabase } from './database-test-safety.js';

/**
 * Plan 28.17: two organizations with the same data. The administrator of one asks every address of the API for the
 * records of the other, names them in bodies and filters, and the database notes every write that touches them.
 */
const PASSWORD = 'SweepPassword1!';
/** The administrator goes last: their requests change the attacker's people the other roles sign in as. */
const ROLES = ['learner', 'mentor', 'instructor', 'manager', 'admin'] as const;
/** Entered by a secret from a link, a QR code or a badge, not by the identifiers of an organization. */
const BY_SECRET = /^(GET|POST|PUT|PATCH|DELETE) \/(public\/checklists\/|auth\/qr\/|auth\/badge\/login|auth\/activate\/qr|auth\/me\/badge\/pin|employee-card\/anonymous-scan)/;
/** Would take away one of the people the other addresses are tried as; its own test is user-data.database.spec. */
const ENDS_A_PERSON = /^\/users\/:id\/anonymize$/;
/** Ending or replacing the attacker's own sign-in would leave nothing to probe with. */
const ENDS_SESSION = /^\/(auth\/(logout|logout-all|change-password|switch-organization|refresh|me\/two-factor|me\/sessions)|organizations\/register)/;

function fakeStorage() {
  const link = (key: string) => Promise.resolve(`https://storage.invalid/${key}`);
  const bytes = (key: string) => Buffer.from(`stored object ${key}`);
  const methods: Record<string, unknown> = {
    isConfigured: () => true, checkReadiness: () => Promise.resolve('ok'),
    getPresignedUrl: link, getInlinePresignedUrl: link, getMultipartPartUrl: link,
    getObjectBytes: (key: string) => Promise.resolve(bytes(key)), getObjectRange: (key: string) => Promise.resolve(bytes(key)),
    getObjectStream: (key: string) => Promise.resolve(Readable.from([bytes(key)])), getObjectSize: () => Promise.resolve(10),
    listAssessmentImages: () => Promise.resolve({ ids: [], nextCursor: null }), listObjects: () => Promise.resolve([]), listMultipartUploads: () => Promise.resolve([]),
    createQuarantineObjectKey: (organization: string, id: string) => `quarantine/organizations/${organization}/${id}`,
    createMaterialObjectKey: (organization: string, id: string) => `organizations/${organization}/materials/${id}`,
  };
  return new Proxy(methods, { get: (target, name: string) => (name in target ? target[name] : name === 'then' ? undefined : () => Promise.resolve(undefined)) });
}

/** Reads cannot disturb each other, so neighbouring ones are asked together and the run fits its time; a change goes alone. */
function together(routes: Route[], size = 8): Route[][] {
  const groups: Route[][] = [];
  for (const route of routes) {
    const last = groups[groups.length - 1];
    if (route.method === 'GET' && last?.[0]?.method === 'GET' && last.length < size) last.push(route);
    else groups.push([route]);
  }
  return groups;
}
const named = (group: Route[]) => group.map((route) => `${route.method} ${route.path}`).join(', ');

describe('organization isolation: every address of the API (plan 28.17)', () => {
  let app: INestApplication;
  let prisma: PrismaClient;
  let schema: Schema;
  let pair: Organizations;
  /** A second twin, untouched by the probes: the control proves every address can be worked with at all. */
  let control: Organizations;
  const attackers = new Map<string, World>();
  const controls = new Map<string, World>();
  const logins = new Map<World, () => Promise<string>>();
  const signedIn = new Map<World, number>();
  const report = { fillFailures: [] as string[], unmarked: [] as string[] };

  /** A person of this role only, so that the requests really carry the rights of the role; the demo has none of some. */
  async function personOf(organizationId: string, role: (typeof ROLES)[number], passwordHash: string) {
    const found = await prisma.user.findFirst({ where: { organizationId, status: 'active', memberships: { some: { role }, every: { role } } }, orderBy: { email: 'asc' } });
    const data = { passwordHash, mustChangePassword: false };
    if (found) return prisma.user.update({ where: { id: found.id }, data });
    return prisma.user.create({ data: { ...data, organizationId, email: `sweep-${role}@example.test`, firstName: 'Sweep', lastName: role, status: 'active', memberships: { create: { role, organizationId } } } });
  }

  async function signIn(base: string, organizationId: string, email: string) {
    const login = await fetch(`${base}/api/v1/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ organizationId, email, password: PASSWORD }) });
    return ((await login.json()) as { accessToken: string }).accessToken;
  }

  /** Dangerous actions want a fresh confirmation; without it they would answer 403 and go untried. */
  const confirm = (who: World) => prisma.session.updateMany({ where: { userId: who.userId }, data: { confirmedAt: new Date() } });

  /** An access token lives 15 minutes and a slow run takes longer: it is renewed before it can expire by itself. */
  async function renewOld(who: World) {
    if (Date.now() - signedIn.get(who)! < 10 * 60_000) return;
    who.token = await logins.get(who)!();
    signedIn.set(who, Date.now());
  }

  /** A sweep that lost its sign-in would pass by asking nothing, so the request that ended it is named. */
  async function keepSignedIn(who: World, route: Route, found: string[]) {
    const own = await fetch(`${who.base}/api/v1/auth/me`, { headers: { authorization: `Bearer ${who.token}` } });
    if (own.status === 200) return;
    found.push(`${who.role} ${route.method} ${route.path} -> ${own.status}`);
    who.token = await logins.get(who)!();
  }

  /** The five people of an organization, signed in, each seeing the records with their own ones first. */
  async function peopleOf(base: string, organizations: Organizations, passwordHash: string) {
    const organizationId = organizations.attacker;
    const people = [];
    for (const role of ROLES) people.push({ role, user: await personOf(organizationId, role, passwordHash) });
    const own = await readRecords(prisma, schema, organizationId);
    const theirs = await readRecords(prisma, schema, pair.victim);
    // Both sides are ordered by the victim's identifiers, which the demo fixes: every run picks the same records.
    const original = new Map([...organizations.twins].map(([from, to]) => [to, from]));
    const worlds = new Map<string, World>();
    for (const { role, user } of people) {
      const token = await signIn(base, organizationId, user.email);
      const who: World = { base, http: (address, init) => fetch(address, init), role, userId: user.id, token, organizations: pair, victimRows: seenBy(theirs, '', (id) => id), ownRows: seenBy(own, user.id, (id) => original.get(id) ?? id) };
      logins.set(who, () => signIn(base, organizationId, user.email));
      signedIn.set(who, Date.now());
      worlds.set(role, who);
    }
    return worlds;
  }

  beforeAll(async () => {
    assertSafeTestDatabase(process.env.DATABASE_URL, { allowExternalHost: process.env.ALLOW_EXTERNAL_TEST_DATABASE === 'true' });
    process.env.NODE_ENV = 'test';
    process.env.JWT_SECRET = process.env.JWT_SECRET ?? 'database-smoke-jwt-secret-32-characters';
    const [{ Test }, { AppModule }, { PrismaService }, { hashPassword }, { UploadService }] = await Promise.all([
      import('@nestjs/testing'), import('../app.module.js'), import('../database/prisma.service.js'), import('../modules/auth/passwords.js'), import('../modules/upload/public.js'),
    ]);
    const module = await Test.createTestingModule({ imports: [AppModule] }).overrideProvider(UploadService).useValue(fakeStorage()).compile();
    app = module.createNestApplication({ logger: false });
    app.setGlobalPrefix('api/v1');
    app.useGlobalFilters(new ApiExceptionFilter());
    await app.listen(0, '127.0.0.1');
    prisma = app.get(PrismaService);
    schema = await readSchema(prisma);

    const seed = await import(new URL('../../prisma/mockup-demo-seed.mjs', import.meta.url).href) as { seedMockupDemo(client: PrismaClient): Promise<void>; MOCKUP_DEMO_ORG_SLUG: string };
    await seed.seedMockupDemo(prisma);
    const victim = (await prisma.organization.findUniqueOrThrow({ where: { slug: seed.MOCKUP_DEMO_ORG_SLUG } })).id;
    report.fillFailures = await fillEmptyTables(prisma, schema, victim);
    pair = await copyOrganization(prisma, schema, victim);
    control = await copyOrganization(prisma, schema, victim, '-c');
    report.unmarked = await markVictim(prisma, schema, victim);
    await watchVictim(prisma, schema, victim);

    const base = await app.getUrl();
    const passwordHash = await hashPassword(PASSWORD);
    for (const [role, who] of await peopleOf(base, pair, passwordHash)) attackers.set(role, who);
    for (const [role, who] of await peopleOf(base, control, passwordHash)) controls.set(role, who);
  }, 600_000);

  afterAll(async () => {
    try {
      if (control) await removeOrganizations(prisma, schema, [pair.victim, pair.attacker, control.attacker]);
    } finally {
      await app?.close();
    }
  }, 300_000);

  it('gives nothing of the other organization and changes nothing in it', async () => {
    const routes = apiRoutes().filter((route) => !ENDS_SESSION.test(route.path));
    // Deletions go last: what they remove of the attacker's own records is needed by the requests before.
    routes.sort((a, b) => Number(a.method === 'DELETE') - Number(b.method === 'DELETE'));
    const calls: Call[] = [];
    const writes: string[] = [];
    const started = Date.now();
    const timings: string[] = [];
    const lostSignIn: string[] = [];
    const noteWrites = async (group: Route[]) => writes.push(...(await victimWrites(prisma)).map((write) => `${named(group)}: ${write}`));
    /** The victim's records asked of one address by one person, every way there is. */
    async function attack(who: World, route: Route) {
      if (!(await mayUse(who, route))) return;
      if (route.params.length) calls.push(...await probeAddress(who, route));
      calls.push(...await probeBody(who, route), ...await probeQuery(who, route));
    }
    for (const who of attackers.values()) {
      for (const group of together(routes)) {
        await renewOld(who);
        await confirm(who);
        await Promise.all(group.map((route) => attack(who, route)));
        await noteWrites(group);
        await keepSignedIn(who, group[0]!, lostSignIn);
      }
      timings.push(`${who.role}: ${calls.length} requests, ${Math.round((Date.now() - started) / 1000)} s`);
    }
    // The control: each address is worked with the own records of the control organization by whoever can.
    const byDoor = [...controls.values()].reverse();
    const unreached: string[] = [];
    async function tryOwn(route: Route) {
      if (BY_SECRET.test(`${route.method} ${route.path}`) || ENDS_A_PERSON.test(route.path)) return;
      const own: Call[] = [];
      for (const who of byDoor) {
        await renewOld(who);
        // The administrator's own probes may have signed the others out of the control organization: that is not a finding.
        await keepSignedIn(who, route, []);
        await confirm(who);
        if (who.role !== 'admin' && !(await mayUse(who, route))) continue;
        for (let nth = 0; nth < 16 && !own.some(wasTried); nth += 1) own.push(...await probeOwn(who, route, nth));
        await keepSignedIn(who, route, lostSignIn);
        if (own.some(wasTried)) break;
      }
      calls.push(...own);
      const last = own[own.length - 1];
      if (!own.some(wasTried)) unreached.push(`${route.method} ${route.path} :: ${last?.status} ${last?.code} ${last?.url} ${JSON.stringify(last?.body ?? '')}`.slice(0, 260));
    }
    for (const group of together(routes)) {
      await Promise.all(group.map((route) => tryOwn(route)));
      await noteWrites(group);
    }
    timings.push(`control: ${calls.length} requests, ${Math.round((Date.now() - started) / 1000)} s`);
    const line = (call: Call) => `${call.route.method} ${call.url} ${JSON.stringify(call.body ?? '')} -> ${call.status} ${call.code ?? ''}`;
    const found = {
      leaks: calls.filter((call) => call.leak).map((call) => `${line(call)} :: ${call.leak}`),
      writes,
      lostSignIn,
      crossReferences: await crossOrganizationReferences(prisma),
      borrowed: await borrowedByAttacker(prisma, schema, pair),
      serverErrors: [...new Set(calls.filter((call) => call.status >= 500 && call.status !== 503).map((call) => `${call.route.method} ${call.route.path} ${call.status}`))],
    };
    if (process.env.SWEEP_REPORT) writeFileSync(process.env.SWEEP_REPORT, JSON.stringify({ ...report, found, unreached, timings, routes: routes.length, calls: calls.map(line) }, null, 1));
    expect(report.fillFailures).toEqual([]);
    expect(report.unmarked).toEqual([]);
    // A new address the sweep cannot yet work with fails here, instead of passing untried.
    expect(unreached.filter((entry) => !NOT_REACHABLE_ON_DEMO.has(entry.split(' :: ')[0]!))).toEqual([]);
    expect(found).toEqual({ leaks: [], writes: [], lostSignIn: [], crossReferences: [], borrowed: [], serverErrors: [] });
  }, 1_200_000);
});
