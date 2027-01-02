// Section «demo» of scripts/admin-mockup-snapshots.mjs. Runs inside the mockup page, so it reads the mockup's own `D`.
/* global D */
export function demoData() {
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
}
