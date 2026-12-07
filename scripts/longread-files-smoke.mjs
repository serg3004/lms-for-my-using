#!/usr/bin/env node
// PR 634: files of a longread on a real stack (API + database + object storage). Creates a longread, uploads a picture of every format,
// audio, video (a small one through the API and a large one in parts straight to the storage), an attachment, waits until each is
// "available", opens its signed link the way a browser does, asks for a range of the video (206), and checks the refusals:
// a program, a file over the size limit, a program hidden behind a picture name, a file the scanner calls infected, and a reader's access.
//
//   LMS_API=http://127.0.0.1:3000/api/v1 LMS_ORG=<organization id> LMS_ADMIN_EMAIL=... LMS_ADMIN_PASSWORD=... \
//   LMS_LEARNER_EMAIL=... LMS_LEARNER_PASSWORD=... LMS_FILE_ORIGIN=<address files must be opened on> \
//   node scripts/longread-files-smoke.mjs [--stub-scanner] [--delete]
//
// --stub-scanner starts a small scanner on 127.0.0.1:8099 that answers like the real one (acknowledges, then calls the API back), so the real
// path "waiting -> scanning -> available / rejected" is checked; start the API with MALWARE_SCANNER_URL=http://127.0.0.1:8099/scan and
// MALWARE_SCANNER_CALLBACK_SECRET=<LMS_SCANNER_SECRET>. Without it the API must use a real scanner or MALWARE_SCANNER_MODE=builtin.
// The script creates data: use test accounts. --delete removes the longread at the end.
import { createServer } from 'node:http';

const env = (name, fallback) => process.env[name] ?? fallback;
const API = env('LMS_API', 'http://127.0.0.1:3000/api/v1');
const ORG = env('LMS_ORG', '10000000-0000-4000-8000-000000000001');
const ADMIN = { email: env('LMS_ADMIN_EMAIL', 'admin@demo.com'), password: env('LMS_ADMIN_PASSWORD', 'Demo1234!') };
const LEARNER = { email: env('LMS_LEARNER_EMAIL', 'learner@demo.com'), password: env('LMS_LEARNER_PASSWORD', 'Demo1234!') };
const FILE_ORIGIN = env('LMS_FILE_ORIGIN', '');
const SECRET = env('LMS_SCANNER_SECRET', 'longread-files-check-secret');
const stub = process.argv.includes('--stub-scanner');
const cleanup = process.argv.includes('--delete');
const MiB = 1024 * 1024;

const rows = [];
let failed = 0;
function check(name, condition, detail = '') {
  rows.push([condition ? 'OK  ' : 'FAIL', name]);
  console.log(`${condition ? 'OK  ' : 'FAIL'} ${name}${condition ? '' : `: ${String(detail).slice(0, 400)}`}`);
  if (!condition) failed += 1;
}
const short = (value) => (typeof value === 'string' ? value : JSON.stringify(value))?.slice(0, 300);
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// ---- files that pass the real checks of the API (container structure, not codecs) ----
const box = (name, ...payload) => { const body = Buffer.concat(payload); const head = Buffer.alloc(8); head.writeUInt32BE(8 + body.length, 0); head.write(name, 4, 'ascii'); return Buffer.concat([head, body]); };
function mp4(totalBytes) {
  const ftyp = box('ftyp', Buffer.from('isom'), Buffer.from([0, 0, 2, 0]), Buffer.from('isomiso2'));
  const hdlr = box('hdlr', Buffer.alloc(8), Buffer.from('vide'), Buffer.alloc(13));
  const moov = box('moov', box('trak', box('mdia', hdlr)));
  const rest = totalBytes - ftyp.length - moov.length - 8;
  return Buffer.concat([ftyp, moov, box('mdat', Buffer.alloc(rest))]);
}
function mp3() {
  const frame = Buffer.alloc(417); frame[0] = 0xff; frame[1] = 0xfb; frame[2] = 0x90; // MPEG-1 layer III, 128 kbit/s, 44.1 kHz
  return Buffer.concat(Array.from({ length: 8 }, () => frame));
}
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200), Buffer.from([0xff, 0xd9])]);
const gif = Buffer.concat([Buffer.from('GIF89a'), Buffer.from([1, 0, 1, 0, 0, 0, 0, 0x3b])]);
const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.from([0x1a, 0, 0, 0]), Buffer.from('WEBPVP8 '), Buffer.alloc(18)]);
const pdf = Buffer.from('%PDF-1.4\n1 0 obj<<>>endobj\ntrailer<<>>\n%%EOF\n');
const fixtures = [
  { name: 'picture.png', type: 'image/png', bytes: png }, { name: 'Снимок экрана 2026.png', type: 'image/png', bytes: png }, { name: 'picture.jpg', type: 'image/jpeg', bytes: jpeg },
  { name: 'picture.gif', type: 'image/gif', bytes: gif }, { name: 'picture.webp', type: 'image/webp', bytes: webp },
  { name: 'sound.mp3', type: 'audio/mpeg', bytes: mp3() }, { name: 'clip.mp4', type: 'video/mp4', bytes: mp4(64 * 1024) },
  { name: 'guide.pdf', type: 'application/pdf', bytes: pdf },
];

// ---- API client ----
async function login({ email, password }) {
  const response = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ organizationId: ORG, email, password }) });
  const body = await response.json().catch(() => ({}));
  if (!body.accessToken) throw new Error(`Login of ${email} failed (${response.status}): ${short(body)}`);
  return body.accessToken;
}
const client = (token) => async (method, path, body) => {
  const response = await fetch(`${API}${path}`, { method, headers: { authorization: `Bearer ${token}`, ...(body === undefined || body instanceof FormData ? {} : { 'content-type': 'application/json' }) }, body: body === undefined ? undefined : body instanceof FormData ? body : JSON.stringify(body) });
  const text = await response.text();
  let json = text; try { json = JSON.parse(text); } catch { /* not JSON */ }
  return { status: response.status, json };
};
const ok = (response) => response.status >= 200 && response.status < 300;

// ---- scanner stub: the same contract as services/malware-scanner ----
const flagged = new Set();
let scannerServer = null;
function startScanner() {
  scannerServer = createServer(async (req, res) => {
    const chunks = []; for await (const chunk of req) chunks.push(chunk);
    if (req.method !== 'POST' || req.headers.authorization !== `Bearer ${SECRET}`) { res.writeHead(401).end(); return; }
    const { materialId } = JSON.parse(Buffer.concat(chunks).toString('utf8'));
    res.writeHead(200).end();
    setTimeout(() => {
      const verdict = flagged.has(materialId) ? { verdict: 'infected', reason: 'Stub.Test-Signature FOUND' } : { verdict: 'clean' };
      void fetch(`${API}/internal/material-scans/${materialId}/result`, { method: 'POST', headers: { 'content-type': 'application/json', authorization: `Bearer ${SECRET}` }, body: JSON.stringify(verdict) });
    }, 300);
  });
  return new Promise((resolve) => scannerServer.listen(8099, '127.0.0.1', resolve));
}

async function untilDone(admin, longreadId, fileId, seconds = 60) {
  let last;
  for (let i = 0; i < seconds * 2; i++) {
    last = (await admin('GET', `/longreads/${longreadId}/files/${fileId}`)).json;
    if (last?.scanStatus === 'available' || last?.scanStatus === 'rejected') return last;
    await sleep(500);
  }
  return last;
}
const form = (name, type, bytes) => { const data = new FormData(); data.append('file', new Blob([bytes], { type }), name); return data; };

async function main() {
  if (stub) await startScanner();
  const admin = client(await login(ADMIN));
  const learner = client(await login(LEARNER));

  const features = await admin('GET', `/organizations/${ORG}/features`);
  if (!features.json?.longreadEnabled) {
    const enabled = await admin('PATCH', `/organizations/${ORG}/features`, { ...features.json, longreadEnabled: true });
    check('longreads are switched on for the organization', ok(enabled), short(enabled.json));
  }
  const created = await admin('POST', '/longreads', { title: `Files check ${Date.now()}` });
  check('a longread is created', ok(created), short(created.json));
  if (!ok(created)) return;
  const id = created.json.id;
  const files = `/longreads/${id}/files`;

  // Every format: declared, uploaded through the API, scanned, opened by its signed link.
  for (const fixture of fixtures) {
    const declared = await admin('POST', files, { files: [{ fileName: fixture.name, mimeType: fixture.type, sizeBytes: fixture.bytes.length }] });
    if (!ok(declared)) { check(`${fixture.name}: declared`, false, `${declared.status} ${short(declared.json)}`); continue; }
    const fileId = declared.json[0].id;
    const uploaded = await admin('POST', `${files}/${fileId}/content`, form(fixture.name, fixture.type, fixture.bytes));
    check(`${fixture.name}: uploaded through the API`, ok(uploaded), `${uploaded.status} ${short(uploaded.json)}`);
    if (!ok(uploaded)) continue;
    const done = await untilDone(admin, id, fileId);
    check(`${fixture.name}: becomes available after the check`, done?.scanStatus === 'available', short(done));
    if (done?.scanStatus !== 'available') continue;
    const link = await admin('GET', `${files}/${fileId}/preview`);
    check(`${fixture.name}: the API gives a signed link`, ok(link) && typeof link.json?.url === 'string', short(link.json));
    if (!link.json?.url) continue;
    if (FILE_ORIGIN) check(`${fixture.name}: the link points to the browser address`, link.json.url.startsWith(FILE_ORIGIN), link.json.url.split('?')[0]);
    const shown = await fetch(link.json.url).catch((error) => ({ status: 0, error }));
    const body = shown.status === 200 ? Buffer.from(await shown.arrayBuffer()) : Buffer.alloc(0);
    check(`${fixture.name}: the link opens and serves the same bytes`, shown.status === 200 && body.equals(fixture.bytes), `HTTP ${shown.status}`);
    if (fixture.type.startsWith('image/')) check(`${fixture.name}: served as ${fixture.type}`, shown.headers?.get('content-type') === fixture.type, shown.headers?.get('content-type'));
  }

  // PR 635: "choose from uploaded" lists the checked pictures of this longread, never other kinds of files.
  const listed = await admin('GET', `${files}?kind=image`);
  check('the author lists uploaded pictures', ok(listed) && Array.isArray(listed.json) && listed.json.length >= 1, `${listed.status} ${short(listed.json)}`);
  if (ok(listed) && Array.isArray(listed.json)) check('the list holds only available pictures', listed.json.every((file) => file.mimeType.startsWith('image/') && file.scanStatus === 'available'), short(listed.json.map((file) => file.mimeType)));
  const listedAsLearner = await learner('GET', `${files}?kind=image`);
  check('a learner cannot list the pictures (403)', listedAsLearner.status === 403, `${listedAsLearner.status}`);

  // PR 637: the library: readers and finishers, the tabs, the archive and a copy that owns its own files.
  const library = await admin('GET', '/longreads?scope=mine&perPage=100');
  const mine = library.json?.items?.find((item) => item.id === id);
  check('the library lists the longread under «Mine» with readers, finishers, version and archive flag', ok(library) && mine && typeof mine.readers === 'number' && typeof mine.completed === 'number' && typeof mine.version === 'number' && mine.archived === false, short(mine ?? library.json));
  const othersTab = await admin('GET', '/longreads?scope=others&perPage=100');
  check('«Organization» does not list the own longread', ok(othersTab) && !othersTab.json.items.some((item) => item.id === id), `${othersTab.status}`);
  const archived = await admin('POST', `/longreads/${id}/archive`, {});
  check('a longread is moved to the archive', ok(archived) && archived.json?.archived === true, short(archived.json));
  const inArchive = await admin('GET', '/longreads?scope=archive&perPage=100');
  const library2 = await admin('GET', '/longreads?perPage=100');
  check('it shows in the archive and not in the library', inArchive.json?.items?.some((item) => item.id === id) && !library2.json?.items?.some((item) => item.id === id), `${inArchive.status} ${library2.status}`);
  const learnerArchive = await learner('POST', `/longreads/${id}/archive`, {});
  check('a learner cannot archive (403)', learnerArchive.status === 403, `${learnerArchive.status}`);
  const restored = await admin('POST', `/longreads/${id}/restore`, {});
  check('the longread is restored from the archive', ok(restored) && restored.json?.archived === false, short(restored.json));
  const copy = await admin('POST', `/longreads/${id}/copy`, { title: 'Copy: files check' });
  check('a copy is created with the given title', ok(copy) && copy.json?.title === 'Copy: files check' && copy.json?.id !== id, `${copy.status} ${short(copy.json)}`);
  if (ok(copy)) {
    const inLibrary = await admin('GET', '/longreads?scope=mine&perPage=100');
    check('the copy is in the library as a draft of its own', inLibrary.json?.items?.some((item) => item.id === copy.json.id && item.published === false), `${inLibrary.status}`);
    if (cleanup) await admin('DELETE', `/longreads/${copy.json.id}`);
  }

  // A large video goes in parts straight to the storage (the browser does the same); the part links must open from the browser address.
  const size = 50 * MiB - 4096, video = mp4(size);
  const bigDeclared = await admin('POST', files, { files: [{ fileName: 'large.mp4', mimeType: 'video/mp4', sizeBytes: size }] });
  check('a 50 MB video is declared', ok(bigDeclared), short(bigDeclared.json));
  if (ok(bigDeclared)) {
    const fileId = bigDeclared.json[0].id;
    const session = await admin('POST', `${files}/${fileId}/multipart`);
    check('a multipart upload starts', ok(session), short(session.json));
    if (ok(session)) {
      const { uploadId, partSizeBytes, parts } = session.json;
      if (FILE_ORIGIN) check('the part links point to the browser address, not to the internal one', parts.every((part) => new URL(part.url).origin === new URL(FILE_ORIGIN).origin), parts[0]?.url?.split('?')[0]);
      const etags = [];
      for (const part of parts) {
        const slice = video.subarray((part.partNumber - 1) * partSizeBytes, Math.min(size, part.partNumber * partSizeBytes));
        const response = await fetch(part.url, { method: 'PUT', body: slice }).catch((error) => ({ status: 0, error }));
        const etag = response.headers?.get('etag');
        if (response.status !== 200 || !etag) { check(`part ${part.partNumber} is uploaded to the storage`, false, `HTTP ${response.status}`); break; }
        etags.push({ partNumber: part.partNumber, etag });
      }
      check('all parts are uploaded to the storage', etags.length === parts.length, `${etags.length} of ${parts.length}`);
      if (etags.length === parts.length) {
        const completed = await admin('POST', `${files}/${fileId}/multipart/${uploadId}/complete`, { parts: etags });
        check('the multipart upload is completed', ok(completed), `${completed.status} ${short(completed.json)}`);
        const done = await untilDone(admin, id, fileId, 120);
        check('the large video becomes available after the check', done?.scanStatus === 'available', short(done));
        const link = done?.scanStatus === 'available' ? await admin('GET', `${files}/${fileId}/preview`) : null;
        if (link?.json?.url) {
          const range = await fetch(link.json.url, { headers: { range: 'bytes=100-199' } }).catch((error) => ({ status: 0, error }));
          check('a range of the video answers 206 (it can be played and rewound)', range.status === 206 && range.headers.get('content-range')?.startsWith('bytes 100-199/'), `HTTP ${range.status} ${range.headers?.get('content-range')}`);
          check('the video is served as video/mp4', range.headers?.get('content-type') === 'video/mp4', range.headers?.get('content-type'));
        }
      }
    }
  }

  // Refusals.
  const exe = await admin('POST', files, { files: [{ fileName: 'tool.exe', mimeType: 'application/x-msdownload', sizeBytes: 100 }] });
  check('a program is refused at once (400)', exe.status === 400, `${exe.status}`);
  const huge = await admin('POST', files, { files: [{ fileName: 'huge.mp4', mimeType: 'video/mp4', sizeBytes: 50 * MiB + 1 }] });
  check('a file over 50 MB is refused at once (400)', huge.status === 400, `${huge.status}`);
  const fake = await admin('POST', files, { files: [{ fileName: 'fake.png', mimeType: 'image/png', sizeBytes: 300 }] });
  if (ok(fake)) {
    const program = Buffer.concat([Buffer.from('MZ'), Buffer.alloc(298)]);
    const sent = await admin('POST', `${files}/${fake.json[0].id}/content`, form('fake.png', 'image/png', program));
    check('a program with a picture name is refused (400)', sent.status === 400, `${sent.status} ${short(sent.json)}`);
  }
  if (stub) {
    const bad = await admin('POST', files, { files: [{ fileName: 'virus.png', mimeType: 'image/png', sizeBytes: png.length }] });
    flagged.add(bad.json[0].id);
    await admin('POST', `${files}/${bad.json[0].id}/content`, form('virus.png', 'image/png', png));
    const verdict = await untilDone(admin, id, bad.json[0].id);
    check('a file the scanner calls infected is rejected with a reason', verdict?.scanStatus === 'rejected' && /FOUND/.test(verdict.scanReason ?? ''), short(verdict));
    const hidden = await admin('GET', `${files}/${bad.json[0].id}/preview`);
    check('a rejected file has no link', hidden.status === 404, `${hidden.status}`);
  }

  // Access: a learner is not an author of the longread.
  const some = (await admin('POST', files, { files: [{ fileName: 'a.png', mimeType: 'image/png', sizeBytes: png.length }] })).json?.[0]?.id;
  if (some) {
    const asLearner = await learner('GET', `${files}/${some}/preview`);
    check('a learner cannot open the author preview of a file (403)', asLearner.status === 403, `${asLearner.status}`);
    const learnerUpload = await learner('POST', files, { files: [{ fileName: 'a.png', mimeType: 'image/png', sizeBytes: png.length }] });
    check('a learner cannot add files (403)', learnerUpload.status === 403, `${learnerUpload.status}`);
  }

  if (cleanup) { const removed = await admin('DELETE', `/longreads/${id}`); check('the longread is deleted', ok(removed), `${removed.status} ${short(removed.json)}`); }
}

try { await main(); } catch (error) { check('the check ran to the end', false, error?.stack ?? error); }
scannerServer?.close();
console.log(`\n${rows.length - failed} of ${rows.length} checks passed.`);
process.exit(failed === 0 ? 0 : 1);
