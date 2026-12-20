import { Global, Module } from '@nestjs/common';

import { ObjectAccessModule } from '../object-access/public.js';
import { CourseAccessPolicy } from './course-access.policy.js';
import { CourseAccessGuard } from './course-access.guard.js';

@Global()
@Module({
  imports: [ObjectAccessModule],
  providers: [CourseAccessPolicy, CourseAccessGuard],
  exports: [CourseAccessPolicy, CourseAccessGuard],
})
export class CourseAccessModule {}
