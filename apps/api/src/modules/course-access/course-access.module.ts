import { Global, Module } from '@nestjs/common';

import { ObjectAccessModule } from '../object-access/public.js';
import { CourseAccessPolicy } from './course-access.policy.js';
import { CourseAccessGuard } from './course-access.guard.js';
import { ContentAccessGuard } from './content-access.guard.js';
import { ContentAccessPolicy } from './content-access.policy.js';

@Global()
@Module({
  imports: [ObjectAccessModule],
  providers: [CourseAccessPolicy, CourseAccessGuard, ContentAccessPolicy, ContentAccessGuard],
  exports: [CourseAccessPolicy, CourseAccessGuard, ContentAccessPolicy, ContentAccessGuard],
})
export class CourseAccessModule {}
