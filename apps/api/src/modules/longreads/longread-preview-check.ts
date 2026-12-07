import { BadRequestException } from '@nestjs/common';
import { longreadPreviewStateSchema, type longreadPreviewQuerySchema } from './longreads.schemas.js';
import type { z } from 'zod';
import type { PreviewCheck } from './longread-reader.service.js';

/** PR 640: reads the «check the conditions» part of a preview request; `undefined` means an ordinary preview. */
export function previewCheck(query: z.infer<typeof longreadPreviewQuerySchema>): PreviewCheck | undefined {
  if (query.check !== 'true') return undefined;
  let raw: unknown = {};
  if (query.state) {
    try { raw = JSON.parse(Buffer.from(query.state, 'base64url').toString('utf8')); } catch { throw new BadRequestException('Invalid preview state'); }
  }
  const state = longreadPreviewStateSchema.safeParse(raw);
  if (!state.success) throw new BadRequestException('Invalid preview state');
  return { state: state.data, ...(query.action ? { action: query.action } : {}), ...(query.blockId ? { blockId: query.blockId } : {}), ...(query.chapter ? { chapter: query.chapter } : {}) };
}
