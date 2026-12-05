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
