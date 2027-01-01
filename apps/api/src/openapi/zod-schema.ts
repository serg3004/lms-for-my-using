import type { ApiResponseSchemaHost } from '@nestjs/swagger';
import { z } from 'zod';

/**
 * The OpenAPI form of a zod schema: `input` is what a client sends (before transforms), `output` is
 * what it gets back. Dates travel as ISO strings.
 */
type SchemaObject = ApiResponseSchemaHost['schema'];

export function openApiSchema(schema: z.ZodType, io: 'input' | 'output'): SchemaObject {
  return z.toJSONSchema(schema, {
    target: 'openapi-3.0',
    io,
    unrepresentable: 'any',
    override: ({ zodSchema, jsonSchema }) => {
      if (zodSchema._zod.def.type === 'date') Object.assign(jsonSchema, { type: 'string', format: 'date-time' });
      // The format already says what the value is; the long expression behind it only bloats the contract.
      if (jsonSchema.format === 'date-time' || jsonSchema.format === 'uuid') delete jsonSchema.pattern;
    },
  }) as SchemaObject;
}
