import { DESCRIPTION_MARKUP_LIMIT, sanitizeDescription } from '@lms/shared/checklist-description';
import { plainText } from '@lms/shared/rich-text';
import { BadRequestException } from '@nestjs/common';

import { isIsoDate } from './checklist-session-view.js';
import type { ContextField } from './checklists.schemas.js';

const LIMIT = 4000;

/** What is kept of the filled context fields: unknown fields and bad values are refused. */
export function contextValuesToStore(fields: ContextField[], values: Record<string, string>) {
  const byId = new Map(fields.map((field) => [field.id, field]));
  for (const [fieldId, value] of Object.entries(values)) {
    const field = byId.get(fieldId);
    if (!field) throw new BadRequestException(`Unknown context field: ${fieldId}`);
    if (field.type === 'date' && value !== '' && !isIsoDate(value)) {
      throw new BadRequestException(`Context field must be an ISO date: ${field.label}`);
    }
  }

  // PR 428: only multi-line fields carry formatting; everything else is stored as typed.
  const cleaned: Record<string, string> = {};
  for (const [fieldId, value] of Object.entries(values)) {
    const rich = byId.get(fieldId)?.type === 'textarea';
    const stored = rich ? sanitizeDescription(value.trim()) : value;
    if (value.length > (rich ? DESCRIPTION_MARKUP_LIMIT : LIMIT) || (rich ? plainText(stored) : stored).length > LIMIT) {
      throw new BadRequestException(`Context value is too long: ${byId.get(fieldId)?.label}`);
    }
    cleaned[fieldId] = rich && plainText(stored).trim() === '' ? '' : stored;
  }
  return cleaned;
}
