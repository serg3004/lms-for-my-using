// The browser opens test pictures through the web proxy: /api/v1/assessment-images/<id>.png. In nginx a regular expression location
// (the static files one) beats a plain prefix location, so /api/ must be declared with `^~`, otherwise an API address that ends in
// .png or .jpg is treated as a static file and never reaches the API.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';

const config = readFileSync(new URL('../infra/nginx/nginx.conf', import.meta.url), 'utf8');

test('/api/ is a ^~ prefix location, so the static-files expression cannot take API requests', () => {
  assert.match(config, /location\s+\^~\s+\/api\/\s*\{/);
  assert.doesNotMatch(config, /location\s+\/api\/\s*\{/);
});

test('the static-files expression exists and covers the picture extensions the API ids use', () => {
  const expression = /location\s+~\*\s+\\\.\(([^)]+)\)\$/.exec(config);
  assert.ok(expression, 'static files location');
  const extensions = expression[1].split('|');
  // If this list grows or an API id gains an extension, the `^~` above is what keeps those requests on the API.
  assert.ok(extensions.includes('png') && extensions.includes('jpg'));
});

// PR 634: the addresses of longread files (pictures, audio, video, attachments) must reach the API too. None of them ends with a file
// extension today (the file is named by its id, the extension is only in the signed storage link, which does not pass nginx), and `^~`
// keeps it that way even if one gains an extension, such as `.../files/<id>.mp4` or `.vtt`.
test('longread file addresses are served by the API, not by the static-files expression', () => {
  const expression = /location\s+~\*\s+\\\.\(([^)]+)\)\$/.exec(config);
  const staticFiles = new RegExp(`\\.(${expression[1]})$`, 'i');
  const id = '38300000-0000-4000-8000-000000000009', file = '38300000-0000-4000-8000-00000000000a';
  const api = [
    `/api/v1/longreads/${id}/files/${file}/preview`, `/api/v1/longreads/${id}/files/${file}/download`, `/api/v1/longreads/${id}/files/${file}/content`,
    `/api/v1/longreads/${id}/files/${file}/multipart`, `/api/v1/longreads/${id}/files/${file}/offline-content`,
    `/api/v1/lessons/${id}/longread/files/${file}/preview`, `/api/v1/lessons/${id}/longread/files/${file}/download`,
  ];
  for (const path of api) assert.ok(!staticFiles.test(path), `${path} must not look like a static file`);
  // If a file address ever ends with an extension, only the `^~ /api/` location keeps it away from the static files expression.
  for (const extension of ['mp4', 'png', 'jpg', 'svg']) assert.ok(staticFiles.test(`/api/v1/longreads/${id}/files/${file}.${extension}`) === ['png', 'jpg', 'svg'].includes(extension));
  assert.match(config, /location\s+\^~\s+\/api\/\s*\{/);
});
