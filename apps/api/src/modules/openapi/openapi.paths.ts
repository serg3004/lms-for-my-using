const defaultErrorResponses = {
  '400': { description: 'Bad request', content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiErrorResponse' } } } },
  '401': { description: 'Unauthorized', content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiErrorResponse' } } } },
  '403': { description: 'Forbidden', content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiErrorResponse' } } } },
  '500': { description: 'Internal server error', content: { 'application/json': { schema: { $ref: '#/components/schemas/ApiErrorResponse' } } } },
} as const;

function operation(summary: string, tags: string[], secured = false) {
  return {
    summary,
    tags,
    ...(secured ? { security: [{ bearerAuth: [] }] } : {}),
    responses: {
      '200': { description: 'Successful response' },
      ...defaultErrorResponses,
    },
  };
}

const accountPaths = () => ({
    '/health': {
      get: operation('Health check', ['Health']),
    },
    '/openapi.json': {
      get: operation('Get manual OpenAPI document', ['OpenAPI']),
    },
    '/auth/login': {
      post: operation('Login', ['Auth']),
    },
    '/auth/logout': {
      post: operation('Logout and clear auth cookies', ['Auth'], true),
    },
    '/auth/logout-all': {
      post: operation('Logout from all active sessions and clear auth cookies', ['Auth'], true),
    },
    '/auth/password-reset/request': {
      post: operation('Request password reset', ['Auth']),
    },
    '/auth/password-reset/confirm': {
      post: operation('Confirm password reset', ['Auth']),
    },
    '/auth/me': {
      get: operation('Get current user', ['Auth'], true),
    },
    '/organizations': {
      get: operation('List organizations', ['Organizations'], true),
      post: operation('Create organization', ['Organizations'], true),
    },
    '/organizations/register': {
      post: operation('Register organization with first admin', ['Organizations']),
    },
    '/organizations/{id}': {
      get: operation('Get organization', ['Organizations'], true),
    },
    '/organizations/{id}/theme': {
      get: operation('Get organization theme settings', ['Organizations'], true),
      patch: operation('Update organization theme settings', ['Organizations'], true),
      delete: operation('Reset organization theme settings', ['Organizations'], true),
    },
});

const peoplePaths = () => ({
    '/users': {
      get: operation('List users', ['Users'], true),
      post: operation('Create user', ['Users'], true),
    },
    '/users/{id}': {
      get: operation('Get user', ['Users'], true),
    },
    '/users/bulk': {
      post: operation('Create users in bulk', ['Users'], true),
    },
    '/users/{id}/reset-password': {
      post: operation('Issue a one-time password reset link for a user', ['Users'], true),
    },
    '/users/{id}/temporary-password': {
      post: operation('Issue a temporary password (shown once; the user must choose their own at the first sign-in)', ['Users'], true),
    },
    '/custom-roles': {
      get: operation('List custom roles', ['Custom roles'], true),
      post: operation('Create a custom role (optionally based on another)', ['Custom roles'], true),
    },
    '/custom-roles/{id}': {
      get: operation('Get a custom role', ['Custom roles'], true),
      patch: operation('Change a custom role (version check, 409 when stale)', ['Custom roles'], true),
    },
    '/custom-roles/{id}/archive': {
      post: operation('Archive a custom role', ['Custom roles'], true),
    },
    '/custom-roles/{id}/assignments': {
      get: operation('List users holding a custom role', ['Custom roles'], true),
    },
    '/custom-roles/{id}/assignments/{userId}': {
      put: operation('Assign a custom role to a user', ['Custom roles'], true),
      delete: operation('Revoke a custom role from a user', ['Custom roles'], true),
    },
    '/custom-roles/users/{userId}/permissions': {
      get: operation('Effective permissions of a user', ['Custom roles'], true),
    },
    '/me/permissions': {
      get: operation('Effective permissions of the signed-in user (display only)', ['Custom roles'], true),
    },
    '/users/import': {
      post: operation('Import users', ['Users'], true),
    },
    '/groups': {
      get: operation('List groups', ['Groups'], true),
      post: operation('Create group', ['Groups'], true),
    },
    '/groups/{id}': {
      get: operation('Get group', ['Groups'], true),
    },
    '/memberships': {
      get: operation('List memberships', ['Memberships'], true),
      post: operation('Create membership', ['Memberships'], true),
    },
    '/memberships/{id}': {
      get: operation('Get membership', ['Memberships'], true),
    },
});

const learningPaths = () => ({
    '/courses': {
      get: operation('List courses', ['Courses'], true),
      post: operation('Create course', ['Courses'], true),
    },
    '/courses/{id}': {
      get: operation('Get course', ['Courses'], true),
    },
    '/courses/{id}/completion': {
      get: operation('Get course completion', ['Courses'], true),
    },
    '/courses/{courseId}/lessons': {
      get: operation('List lessons for course', ['Lessons'], true),
      post: operation('Create lesson for course', ['Lessons'], true),
    },
    '/lessons/{id}': {
      get: operation('Get lesson', ['Lessons'], true),
    },
    '/courses/{courseId}/materials': {
      get: operation('List course materials', ['Materials'], true),
      post: operation('Create course material', ['Materials'], true),
    },
    '/materials/{id}': {
      get: operation('Get course material', ['Materials'], true),
    },
    '/progress': {
      get: operation('List progress records', ['Progress'], true),
      post: operation('Create progress record', ['Progress'], true),
    },
    '/progress/{id}': {
      get: operation('Get progress record', ['Progress'], true),
    },
    '/assignments': {
      get: operation('List assignments', ['Assignments'], true),
      post: operation('Create assignment', ['Assignments'], true),
    },
    '/assignments/{id}': {
      get: operation('Get assignment', ['Assignments'], true),
    },
});

const assessmentPaths = () => ({
    '/assessments': {
      get: operation('List assessments', ['Assessments'], true),
      post: operation('Create assessment', ['Assessments'], true),
    },
    '/assessments/{id}': {
      get: operation('Get assessment', ['Assessments'], true),
    },
    '/assessments/{assessmentId}/questions': {
      get: operation('List assessment questions', ['AssessmentQuestions'], true),
      post: operation('Create assessment question', ['AssessmentQuestions'], true),
    },
    '/questions/{id}': {
      get: operation('Get assessment question', ['AssessmentQuestions'], true),
    },
    '/questions/{questionId}/options': {
      get: operation('List answer options', ['AssessmentQuestions'], true),
      post: operation('Create answer option', ['AssessmentQuestions'], true),
    },
    '/assessments/{assessmentId}/attempts': {
      get: operation('List assessment attempts', ['AssessmentAttempts'], true),
      post: operation('Create assessment attempt', ['AssessmentAttempts'], true),
    },
    '/assessments/{assessmentId}/results': {
      get: operation('List assessment results', ['AssessmentAttempts'], true),
    },
    '/assessments/{assessmentId}/report': {
      get: operation('Get assessment report', ['AssessmentAttempts'], true),
    },
    '/attempts/{id}': {
      get: operation('Get assessment attempt', ['AssessmentAttempts'], true),
    },
    '/attempts/{id}/result': {
      get: operation('Get assessment attempt result', ['AssessmentAttempts'], true),
    },
    '/certificates': {
      get: operation('List certificates', ['Certificates'], true),
      post: operation('Issue certificate', ['Certificates'], true),
    },
    '/certificates/{id}': {
      get: operation('Get certificate', ['Certificates'], true),
    },
});

export const documentedPaths = () => ({ ...accountPaths(), ...peoplePaths(), ...learningPaths(), ...assessmentPaths() });
