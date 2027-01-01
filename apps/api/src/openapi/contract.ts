import type { OpenAPIObject } from '@nestjs/swagger';

/** Answers every route shares: written once in `components` and referred to, which halves the file. */
const SHARED_ERRORS = ['400', '401', '403', '500'] as const;

function sorted(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(sorted);
  if (value === null || typeof value !== 'object') return value;
  return Object.fromEntries(Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)).map(([key, entry]) => [key, sorted(entry)]));
}

function withSharedErrors(document: OpenAPIObject): OpenAPIObject {
  const copy = JSON.parse(JSON.stringify(document)) as OpenAPIObject;
  const responses: Record<string, unknown> = {};
  for (const operation of Object.values(copy.paths).flatMap((item) => Object.values(item as Record<string, { responses: Record<string, unknown> }>))) {
    for (const status of SHARED_ERRORS) {
      const response = operation.responses?.[status];
      if (!response) continue;
      responses[`Error${status}`] ??= response;
      if (JSON.stringify(responses[`Error${status}`]) === JSON.stringify(response)) operation.responses[status] = { $ref: `#/components/responses/Error${status}` };
    }
  }
  copy.components = { ...copy.components, responses: responses as NonNullable<OpenAPIObject['components']>['responses'] };
  return copy;
}

/** The committed form of the API contract: keys in a fixed order, so the same code always gives the same file. */
export function serializeContract(document: OpenAPIObject): string {
  return `${JSON.stringify(sorted(withSharedErrors(document)), null, 1)}\n`;
}
