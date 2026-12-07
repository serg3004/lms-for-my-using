#!/usr/bin/env node
// PR 642: the whole life of a longread on a real stack (API + database + object storage + the scanner path). An author creates a
// longread with a heading, text, a picture, a video, an exercise and a «Continue» condition, publishes it and gives it to an employee;
// the employee reads it and is stopped by the condition until the exercise is answered correctly; the author opens the analytics; the
// longread is deleted. Files go through the same route as in the browser: the picture through the API, the video in parts to the storage.
//
//   LMS_API=http://127.0.0.1:3000/api/v1 LMS_ORG=<organization id> LMS_ADMIN_EMAIL=... LMS_ADMIN_PASSWORD=... \
//   LMS_LEARNER_EMAIL=... LMS_LEARNER_PASSWORD=... LMS_FILE_ORIGIN=<address files must be opened on> \
//   node scripts/longread-smoke.mjs --media [--stub-scanner] [--delete]
//
// --media uploads a photo and a video (over 8 MB, so it goes in parts); without it the longread has text and the exercise only.
// --stub-scanner starts the same scanner stub as scripts/longread-files-smoke.mjs (see there for the API variables).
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
const media = process.argv.includes('--media');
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
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');

// ---- API client ----
async function login({ email, password }, full = false) {
  const response = await fetch(`${API}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ organizationId: ORG, email, password }) });
  const body = await response.json().catch(() => ({}));
  if (!body.accessToken) throw new Error(`Login of ${email} failed (${response.status}): ${short(body)}`);
  return full ? { token: body.accessToken, userId: body.user?.id } : body.accessToken;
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

async function upload(admin, id, name, type, bytes, { parts = false } = {}) {
  const files = `/longreads/${id}/files`;
  const declared = await admin('POST', files, { files: [{ fileName: name, mimeType: type, sizeBytes: bytes.length }] });
  if (!ok(declared)) { check(`${name}: declared`, false, `${declared.status} ${short(declared.json)}`); return null; }
  const fileId = declared.json[0].id;
  if (!parts) {
    const sent = await admin('POST', `${files}/${fileId}/content`, form(name, type, bytes));
    check(`${name}: uploaded through the API`, ok(sent), `${sent.status} ${short(sent.json)}`);
    if (!ok(sent)) return null;
  } else {
    const session = await admin('POST', `${files}/${fileId}/multipart`);
    check(`${name}: the multipart upload starts`, ok(session), short(session.json));
    if (!ok(session)) return null;
    const { uploadId, partSizeBytes, parts: links } = session.json, etags = [];
    for (const part of links) {
      const slice = bytes.subarray((part.partNumber - 1) * partSizeBytes, Math.min(bytes.length, part.partNumber * partSizeBytes));
      const response = await fetch(part.url, { method: 'PUT', body: slice }).catch((error) => ({ status: 0, error }));
      const etag = response.headers?.get('etag');
      if (response.status !== 200 || !etag) { check(`${name}: part ${part.partNumber} reaches the storage`, false, `HTTP ${response.status}`); return null; }
      etags.push({ partNumber: part.partNumber, etag });
    }
    const completed = await admin('POST', `${files}/${fileId}/multipart/${uploadId}/complete`, { parts: etags });
    check(`${name}: the parts are put together`, ok(completed), `${completed.status} ${short(completed.json)}`);
    if (!ok(completed)) return null;
  }
  const done = await untilDone(admin, id, fileId, 120);
  check(`${name}: becomes available after the check`, done?.scanStatus === 'available', short(done));
  return done?.scanStatus === 'available' ? fileId : null;
}
const runs = (text) => [{ text }];
const uuid = () => crypto.randomUUID();

let createdId = null, adminForCleanup = null;
async function main() {
  if (stub) await startScanner();
  const adminLogin = await login(ADMIN, true), learnerLogin = await login(LEARNER, true);
  const admin = adminForCleanup = client(adminLogin.token), learner = client(learnerLogin.token);

  const features = await admin('GET', `/organizations/${ORG}/features`);
  if (!features.json?.longreadEnabled) {
    const enabled = await admin('PATCH', `/organizations/${ORG}/features`, { ...features.json, longreadEnabled: true });
    check('longreads are switched on for the organization', ok(enabled), short(enabled.json));
  }

  // 1. The author creates the longread.
  const created = await admin('POST', '/longreads', { title: `Acceptance ${Date.now()}` });
  check('a longread is created', ok(created), short(created.json));
  if (!ok(created)) return;
  const id = createdId = created.json.id;
  let revision = (await admin('GET', `/longreads/${id}/draft`)).json.revision;

  // 2. Photo and video go to the storage the way the browser sends them.
  let photoId = null, videoId = null;
  if (media) {
    photoId = await upload(admin, id, 'photo.png', 'image/png', png);
    const size = 9 * MiB, video = mp4(size);
    videoId = await upload(admin, id, 'lesson.mp4', 'video/mp4', video, { parts: true });
    for (const [name, fileId, type] of [['photo', photoId, 'image/png'], ['video', videoId, 'video/mp4']]) {
      if (!fileId) continue;
      const link = await admin('GET', `/longreads/${id}/files/${fileId}/preview`);
      const shown = link.json?.url ? await fetch(link.json.url, { headers: name === 'video' ? { range: 'bytes=0-99' } : {} }).catch(() => ({ status: 0 })) : { status: 0 };
      check(`the ${name} opens by its signed link`, shown.status === (name === 'video' ? 206 : 200) && shown.headers.get('content-type') === type, `HTTP ${shown.status} ${link.status}`);
    }
  }

  // 3. An exercise: one question with a right and a wrong option.
  const question = await admin('POST', `/longreads/${id}/questions`, { revision, question: { type: 'single_choice', title: 'Where to look first?', text: 'Where do you look first?', options: [{ text: 'At the sign', isCorrect: true }, { text: 'At the phone', isCorrect: false }] } });
  check('an exercise question is saved', ok(question), `${question.status} ${short(question.json)}`);
  if (!ok(question)) return;
  revision = question.json.revision;

  // 4. The draft: heading, text, picture, video, exercise and the «Continue» condition, then a second chapter.
  const draft = (await admin('GET', `/longreads/${id}/draft`)).json;
  const chapterOne = { id: draft.chapters[0].id, title: 'Chapter 1', hidden: false, blocks: [
    { type: 'heading', content: { level: 1, runs: runs('Safety on site') } },
    { type: 'paragraph', content: { runs: runs('Read, look, answer.') } },
    ...(photoId ? [{ type: 'image', content: { fileId: photoId, alt: 'A sign at the gate', caption: '', width: 60, align: 'center' } }] : []),
    ...(videoId ? [{ type: 'video', content: { source: 'file', fileId: videoId, caption: '', width: 100, poster: null } }] : []),
    { type: 'exercise', content: { questionId: question.json.questionId, mode: 'practice', required: true, weight: 1, hint: '', maxAttempts: 3, passingScore: 70, feedback: 'result' } },
    { type: 'continue', content: { mode: 'correct', minViewSeconds: 0, label: 'Continue' } },
  ].map((block) => ({ schemaVersion: 1, ...block })) };
  const chapterTwo = { title: 'Chapter 2', hidden: false, blocks: [{ type: 'paragraph', schemaVersion: 1, content: { runs: runs('Well done.') } }] };
  const saved = await admin('PUT', `/longreads/${id}/draft`, { revision, settings: draft.settings, chapters: [chapterOne, chapterTwo] });
  check('the draft with all blocks is saved', ok(saved), `${saved.status} ${short(saved.json)}`);
  if (!ok(saved)) return;
  revision = saved.json.revision ?? (await admin('GET', `/longreads/${id}/draft`)).json.revision;

  // 5. Publishing is checked, then the longread is published.
  const verdict = await admin('GET', `/longreads/${id}/publish-check`);
  check('the publish check answers', ok(verdict), `${verdict.status} ${short(verdict.json)}`);
  const published = await admin('POST', `/longreads/${id}/publish`, { revision });
  check('the longread is published', ok(published), `${published.status} ${short(published.json)}`);
  if (!ok(published)) return;
  const version = published.json.version;

  // 6. It is given to the employee.
  const before = await learner('GET', `/longreads/${id}/published`);
  check('before it is given, the employee cannot read it', !ok(before), `${before.status}`);
  const assigned = await admin('POST', `/longreads/${id}/assignments`, { target: 'user', targetId: learnerLogin.userId, dueAt: new Date(Date.now() + 7 * 86400000).toISOString() });
  check('the longread is given to the employee', ok(assigned), `${assigned.status} ${short(assigned.json)}`);
  const mine = await learner('GET', '/longreads/standalone/mine');
  check('the employee sees it in «My materials»', ok(mine) && JSON.stringify(mine.json).includes(id), `${mine.status} ${short(mine.json)}`);

  // 7. The employee reads it.
  const read = await learner('GET', `/longreads/${id}/published`);
  check('the employee opens the published longread', ok(read) && read.json.chapters?.length === 2, `${read.status} ${short(read.json)}`);
  if (!ok(read)) return;
  const first = read.json.chapters[0];
  const blockTypes = first.blocks.map((block) => block.type);
  check('the first chapter holds the heading, the text, the exercise and the condition', ['heading', 'paragraph', 'exercise', 'continue'].every((type) => blockTypes.includes(type)), blockTypes.join(','));
  if (media) {
    const image = first.blocks.find((block) => block.type === 'image'), video = first.blocks.find((block) => block.type === 'video');
    for (const [name, block, type] of [['picture', image, 'image/png'], ['video', video, 'video/mp4']]) {
      const link = block ? await learner('GET', `/longreads/${id}/files/${block.content.fileId}/download`) : null;
      const url = link?.json?.url;
      const shown = url ? await fetch(url, { headers: { range: 'bytes=0-99' } }).catch(() => ({ status: 0 })) : { status: 0 };
      check(`the employee opens the ${name} by its link`, [200, 206].includes(shown.status) && shown.headers.get('content-type') === type, `${link?.status} HTTP ${shown.status} ${short(link?.json)}`);
    }
  }
  const exerciseBlock = first.blocks.find((block) => block.type === 'exercise');
  const continueBlock = first.blocks.find((block) => block.type === 'continue');
  const wrongOption = exerciseBlock?.question?.options?.find((option) => option.text === 'At the phone');
  const rightOption = exerciseBlock?.question?.options?.find((option) => option.text === 'At the sign');
  check('the exercise reaches the employee without the right answer marked', exerciseBlock?.question && !JSON.stringify(exerciseBlock.question).includes('isCorrect'), short(exerciseBlock));

  // 8. «Continue» stops the employee until the exercise is answered correctly.
  const blocked = await learner('POST', `/longreads/${id}/completion`, { version, chapter: first.anchor, blockId: continueBlock?.id });
  check('«Continue» is refused before the exercise is answered (422)', blocked.status === 422, `${blocked.status} ${short(blocked.json)}`);
  const attempt = (option, n) => learner('POST', `/longreads/${id}/exercises/${exerciseBlock.id}/attempts`, { version, requestId: uuid(), expectedAttempt: n, answer: { questionId: exerciseBlock.question.id, selectedOptionId: option.id } });
  const wrong = await attempt(wrongOption, 1);
  check('a wrong answer is accepted as an attempt', ok(wrong), `${wrong.status} ${short(wrong.json)}`);
  const stillBlocked = await learner('POST', `/longreads/${id}/completion`, { version, chapter: first.anchor, blockId: continueBlock?.id });
  check('«Continue» is still refused after a wrong answer', stillBlocked.status === 422, `${stillBlocked.status} ${short(stillBlocked.json)}`);
  const right = await attempt(rightOption, 2);
  check('the right answer is accepted', ok(right), `${right.status} ${short(right.json)}`);
  const allowed = await learner('POST', `/longreads/${id}/completion`, { version, chapter: first.anchor, blockId: continueBlock?.id });
  check('«Continue» works after the right answer', ok(allowed), `${allowed.status} ${short(allowed.json)}`);
  const firstDone = await learner('POST', `/longreads/${id}/completion`, { version, chapter: first.anchor });
  check('the first chapter is finished', ok(firstDone) && firstDone.json?.completion?.completedCount === 1 && firstDone.json.completion.percentage === 50, `${firstDone.status} ${short(firstDone.json)}`);
  const second = read.json.chapters[1];
  const last = await learner('POST', `/longreads/${id}/completion`, { version, chapter: second.anchor });
  check('the last chapter is finished and the longread is complete (100%)', ok(last) && last.json?.completion?.completed === true && last.json.completion.percentage === 100, `${last.status} ${short(last.json)}`);

  // 9. The author's analytics see the employee.
  const analytics = await admin('GET', `/longreads/${id}/analytics`);
  check('the analytics open', ok(analytics), `${analytics.status} ${short(analytics.json)}`);
  check('the analytics count the employee as having finished it', analytics.json?.summary?.readers === 1 && analytics.json.summary.completed === 1 && analytics.json.summary.completionPercent === 100, short(analytics.json?.summary));
  check('the analytics list both chapters as entered and completed', analytics.json?.chapters?.length === 2 && analytics.json.chapters.every((chapter) => chapter.entered === 1 && chapter.completed === 1), short(analytics.json?.chapters));

}

try { await main(); } catch (error) { check('the check ran to the end', false, error?.stack ?? error); }
if (cleanup && createdId) { const removed = await adminForCleanup('DELETE', `/longreads/${createdId}`); check('the longread is deleted', ok(removed), `${removed.status} ${short(removed.json)}`); }
scannerServer?.close();
console.log(`\n${rows.length - failed} of ${rows.length} checks passed.`);
process.exit(failed === 0 ? 0 : 1);
