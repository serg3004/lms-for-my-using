import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';

import 'reflect-metadata';
import type { INestApplication } from '@nestjs/common';

import { serializeContract } from './contract.js';

// Plan 28.19: the committed contract is what the code answers with. A change of a route or of a
// described shape fails here until `pnpm docs:generate` is run, and then the change is seen in review
// (and checked for breaking old clients by scripts/api-contract-breaking.mjs).
describe('API contract file', () => {
  let app: INestApplication;

  beforeAll(async () => {
    process.env.NODE_ENV ??= 'test';
    process.env.JWT_SECRET ??= 'contract-test-jwt-secret-at-least-32-chars';
    process.env.DATABASE_URL ??= 'postgresql://docs:docs@127.0.0.1:5432/docs_generation';
    process.env.BACKGROUND_JOBS_RUN_WORKER = 'false';
    const { NestFactory } = await import('@nestjs/core');
    const { AppModule } = await import('../app.module.js');
    app = await NestFactory.create(AppModule, { logger: false });
    app.setGlobalPrefix('api/v1');
  }, 60_000);

  afterAll(async () => {
    await app?.close();
  });

  it('is up to date (run `pnpm docs:generate` after changing a route)', async () => {
    const { createOpenApiDocument } = await import('./swagger.js');
    const committed = await readFile(resolve(process.cwd(), 'openapi/contract.json'), 'utf8');
    expect(serializeContract(createOpenApiDocument(app)) === committed).toBe(true);
  }, 60_000);
});
