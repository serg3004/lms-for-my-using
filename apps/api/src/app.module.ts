import { Module } from '@nestjs/common';
import { LoggerModule } from 'nestjs-pino';

import { PINO_REDACT_PATHS, redactAnalyticsFilters } from './common/logger/redact-paths.js';
import { ObservabilityModule } from './common/observability/observability.module.js';
import { getTelemetryContext, resolveRequestId } from './common/telemetry/telemetry-context.js';
import { DatabaseModule } from './database/database.module.js';
import { AssessmentAttemptsModule } from './modules/assessment-attempts/assessment-attempts.module.js';
import { AssessmentQuestionsModule } from './modules/assessment-questions/assessment-questions.module.js';
import { AssessmentsModule } from './modules/assessments/assessments.module.js';
import { LibraryFoldersModule } from './modules/library-folders/library-folders.module.js';
import { ObjectAccessModule } from './modules/object-access/object-access.module.js';
import { MaterialProjectsModule } from './modules/material-projects/material-projects.module.js';
import { AssignmentsModule } from './modules/assignments/assignments.module.js';
import { BackgroundJobsModule } from './modules/background-jobs/background-jobs.module.js';
import { AuthModule } from './modules/auth/auth.module.js';
import { CertificatesModule } from './modules/certificates/certificates.module.js';
import { ChecklistsModule } from './modules/checklists/checklists.module.js';
import { CourseMaterialsModule } from './modules/course-materials/course-materials.module.js';
import { CourseAccessModule } from './modules/course-access/course-access.module.js';
import { CoursesModule } from './modules/courses/courses.module.js';
import { DepartmentManagersModule } from './modules/department-managers/department-managers.module.js';
import { CustomRolesModule } from './modules/custom-roles/custom-roles.module.js';
import { DepartmentMembershipsModule } from './modules/department-memberships/department-memberships.module.js';
import { DepartmentsModule } from './modules/departments/departments.module.js';
import { GroupsModule } from './modules/groups/groups.module.js';
import { HealthModule } from './modules/health/health.module.js';
import { LessonsModule } from './modules/lessons/lessons.module.js';
import { AiModule } from './modules/ai/ai.module.js';
import { LongreadsModule } from './modules/longreads/longreads.module.js';
import { ManagerModule } from './modules/manager/manager.module.js';
import { MembershipsModule } from './modules/memberships/memberships.module.js';
import { ManagerTeamScopeModule } from './modules/manager-team-scope/manager-team-scope.module.js';
import { AuditLogModule } from './modules/audit-log/audit-log.module.js';
import { JobMonitorModule } from './modules/job-monitor/job-monitor.module.js';
import { ChangelogModule } from './modules/changelog/changelog.module.js';
import { EmployeeCardModule } from './modules/employee-card/employee-card.module.js';
import { LearnerDashboardModule } from './modules/learner-dashboard/learner-dashboard.module.js';
import { NotificationsModule } from './modules/notifications/notifications.module.js';
import { AccountsModule } from './modules/accounts/accounts.module.js';
import { WorkplacesModule } from './modules/workplaces/workplaces.module.js';
import { WorkSubmissionsModule } from './modules/work-submissions/work-submissions.module.js';
import { OpenApiModule } from './modules/openapi/openapi.module.js';
import { OutboxModule } from './modules/outbox/public.js';
import { OrganizationsModule } from './modules/organizations/organizations.module.js';
import { OrganizationAccessScopeModule } from './modules/organization-access-scope/organization-access-scope.module.js';
import { AssignmentRulesModule } from './modules/assignment-rules/assignment-rules.module.js';
import { OrgStructureAdminModule } from './modules/org-structure-admin/org-structure-admin.module.js';
import { OrgExternalReferencesModule } from './modules/org-external-references/org-external-references.module.js';
import { PositionCoursesModule } from './modules/position-courses/position-courses.module.js';
import { PositionsModule } from './modules/positions/positions.module.js';
import { LearningTargetsModule } from './modules/learning-targets/learning-targets.module.js';
import { ProgressModule } from './modules/progress/progress.module.js';
import { ReportingLinesModule } from './modules/reporting-lines/reporting-lines.module.js';
import { ReportsModule } from './modules/reports/reports.module.js';
import { UndoModule } from './modules/undo/public.js';
import { UploadModule } from './modules/upload/upload.module.js';
import { UsersModule } from './modules/users/users.module.js';
import { UserFieldsModule } from './modules/user-fields/public.js';

@Module({
  imports: [
    LoggerModule.forRoot({
      pinoHttp: {
        level: process.env['LOG_LEVEL'] ?? 'info',
        transport:
          process.env['NODE_ENV'] !== 'production'
            ? { target: 'pino-pretty', options: { colorize: true, singleLine: true } }
            : undefined,
        redact: { paths: PINO_REDACT_PATHS, censor: '[REDACTED]' },
        serializers: {
          req: (req) => ({
            ...req,
            url: typeof req.url === 'string' ? redactAnalyticsFilters(req.url) : req.url,
            headers: typeof req.headers?.referer === 'string'
              ? { ...req.headers, referer: redactAnalyticsFilters(req.headers.referer) }
              : req.headers,
          }),
        },
        genReqId: (req) => {
          const requestId = resolveRequestId(req.headers['x-request-id']);
          // Reuse the logger's ID in the application telemetry middleware instead
          // of generating a second ID when the caller omitted the header.
          req.headers['x-request-id'] = requestId;
          return requestId;
        },
        mixin: () => {
          const context = getTelemetryContext();
          return context ? { requestId: context.requestId } : {};
        },
        autoLogging: { ignore: (req) => req.url?.startsWith('/api/v1/health') ?? false },
      },
    }),
    DatabaseModule,
    ObservabilityModule,
    CourseAccessModule,
    AssessmentAttemptsModule,
    AssessmentQuestionsModule,
    AssessmentsModule,
    LibraryFoldersModule,
    MaterialProjectsModule,
    ObjectAccessModule,
    AssignmentsModule,
    BackgroundJobsModule,
    AuthModule,
    CertificatesModule,
    ChecklistsModule,
    CourseMaterialsModule,
    CoursesModule,
    DepartmentManagersModule,
    CustomRolesModule,
    DepartmentMembershipsModule,
    DepartmentsModule,
    PositionsModule,
    PositionCoursesModule,
    LearningTargetsModule,
    GroupsModule,
    HealthModule,
    LessonsModule,
    AiModule,
    LongreadsModule,
    ManagerModule,
    MembershipsModule,
    ManagerTeamScopeModule,
    NotificationsModule,
    WorkplacesModule,
    WorkSubmissionsModule,
    AccountsModule,
    AuditLogModule,
    JobMonitorModule,
    ChangelogModule,
    EmployeeCardModule,
    LearnerDashboardModule,
    OpenApiModule,
    OutboxModule,
    OrganizationsModule,
    OrganizationAccessScopeModule,
    OrgStructureAdminModule,
    AssignmentRulesModule,
    OrgExternalReferencesModule,
    ProgressModule,
    ReportingLinesModule,
    UndoModule,
    ReportsModule,
    UploadModule,
    UsersModule,
    UserFieldsModule,
  ],
})
export class AppModule {}
