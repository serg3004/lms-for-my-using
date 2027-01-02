import { documentedPaths } from './openapi.paths.js';

/** @deprecated Use the runtime document exposed at /api/v1/api-json. */
type OpenApiDocument = {
  openapi: '3.0.3';
  info: {
    title: string;
    description: string;
    version: string;
  };
  servers: Array<{ url: string }>;
  tags: Array<{ name: string; description: string }>;
  paths: Record<string, unknown>;
  components: {
    securitySchemes: Record<string, unknown>;
    schemas: Record<string, unknown>;
  };
};

const apiErrorDetailSchema = {
  type: 'object',
  properties: {
    field: { type: 'string' },
    message: { type: 'string' },
    code: { type: 'string' },
  },
  required: ['message'],
} as const;

const apiErrorResponseSchema = {
  type: 'object',
  properties: {
    statusCode: { type: 'integer', example: 400 },
    error: {
      type: 'object',
      properties: {
        code: { type: 'string', example: 'VALIDATION_ERROR' },
        message: { type: 'string', example: 'Validation failed' },
        details: {
          type: 'array',
          items: { $ref: '#/components/schemas/ApiErrorDetail' },
        },
      },
      required: ['code', 'message'],
    },
    path: { type: 'string', example: '/api/v1/example' },
    timestamp: { type: 'string', example: '2026-05-27T00:00:00.000Z' },
  },
  required: ['statusCode', 'error', 'path', 'timestamp'],
} as const;

const documentedTags = () => [
  { name: 'Health', description: 'Health check endpoints' },
  { name: 'Auth', description: 'Authentication endpoints' },
  { name: 'Organizations', description: 'Organization and tenant bootstrap endpoints' },
  { name: 'Users', description: 'User management endpoints' },
  { name: 'Custom roles', description: 'Custom roles, their assignments and effective permissions (administrator)' },
  { name: 'Groups', description: 'Group management endpoints' },
  { name: 'Memberships', description: 'User membership endpoints' },
  { name: 'Courses', description: 'Course endpoints' },
  { name: 'Lessons', description: 'Lesson endpoints' },
  { name: 'Materials', description: 'Course material endpoints' },
  { name: 'Progress', description: 'Learning progress endpoints' },
  { name: 'Assignments', description: 'Assignment endpoints' },
  { name: 'Assessments', description: 'Assessment endpoints' },
  { name: 'AssessmentQuestions', description: 'Assessment question and answer option endpoints' },
  { name: 'AssessmentAttempts', description: 'Assessment attempt, result, and report endpoints' },
  { name: 'Certificates', description: 'Certificate endpoints' },
  { name: 'OpenAPI', description: 'Manual OpenAPI document endpoint' },
];

export function getOpenApiDocument(): OpenApiDocument {
  return {
    openapi: '3.0.3',
    info: {
      title: 'LMS API',
      description: 'Manual MVP API documentation skeleton for the LMS project.',
      version: '0.0.0',
    },
    servers: [{
      url: '/api/v1',
    }],
    tags: documentedTags(),
    paths: documentedPaths(),
    components: {
      securitySchemes: {
        bearerAuth: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'JWT',
        },
      },
      schemas: {
        ApiErrorDetail: apiErrorDetailSchema,
        ApiErrorResponse: apiErrorResponseSchema,
      },
    },
  };
}
