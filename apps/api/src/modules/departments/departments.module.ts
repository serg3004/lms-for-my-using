import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module.js';
import { DepartmentTypesService } from './department-types.service.js';
import { DepartmentsController } from './departments.controller.js';
import { DepartmentsService } from './departments.service.js';
import { ObjectAccessModule } from '../object-access/public.js';

@Module({
  imports: [ObjectAccessModule, AuthModule],
  controllers: [DepartmentsController],
  providers: [DepartmentsService, DepartmentTypesService],
})
export class DepartmentsModule {}
