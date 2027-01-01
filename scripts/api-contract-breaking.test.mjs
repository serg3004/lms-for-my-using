import assert from 'node:assert/strict';
import { test } from 'node:test';

import { breakingChanges } from './api-contract-breaking.mjs';

const answer = (properties, required = Object.keys(properties)) => ({ content: { 'application/json': { schema: { type: 'object', properties, required } } } });
const text = { type: 'string' };
const contract = (get, extra = {}) => ({ paths: { '/a': { get }, ...extra } });
const before = contract({ parameters: [], responses: { 200: answer({ id: text, name: text }) } });

test('an added field or route is not a break', () => {
  const after = contract({ parameters: [], responses: { 200: answer({ id: text, name: text, more: text }) } }, { '/b': { get: { responses: {} } } });
  assert.deepEqual(breakingChanges(before, after), []);
});

test('a removed route, a removed or changed field break an opened site', () => {
  assert.deepEqual(breakingChanges(before, { paths: {} }), ['GET /a: removed']);
  assert.deepEqual(breakingChanges(before, contract({ responses: { 200: answer({ id: text }) } })), ['GET /a → 200.name: removed from the answer']);
  assert.deepEqual(breakingChanges(before, contract({ responses: { 200: answer({ id: { type: 'number' }, name: text }) } })), ['GET /a → 200.id: type string became number']);
  assert.deepEqual(breakingChanges(before, contract({ responses: { 200: answer({ id: text, name: { ...text, nullable: true } }, ['name']) } })),
    ['GET /a → 200.id: may now be missing', 'GET /a → 200.name: may now be null']);
});

test('a newly required input and a value that is no longer accepted break it too', () => {
  const post = (properties, required) => ({ paths: { '/a': { post: { requestBody: answer(properties, required), responses: {} } } } });
  const old = post({ kind: { type: 'string', enum: ['x', 'y'] } }, []);
  assert.deepEqual(breakingChanges(old, post({ kind: { type: 'string', enum: ['x'] }, code: text }, ['code'])),
    ['POST /a body.code: newly required', 'POST /a body.kind: value y no longer accepted']);
  const query = (needed) => contract({ parameters: [{ in: 'query', name: 'q', required: needed, schema: text }], responses: {} });
  assert.deepEqual(breakingChanges(query(false), query(true)), ['GET /a query q: newly required']);
});
