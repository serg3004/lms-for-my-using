import { StandaloneMaterialGuard } from './standalone-material.guard.js';
import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module.js';
import { CourseAccessModule } from '../course-access/course-access.module.js';
import { UploadModule } from '../upload/upload.module.js';
import { CourseMaterialsController } from './course-materials.controller.js';
import { CourseMaterialsService } from './course-materials.service.js';
import { MaterialMalwareScanController } from './material-malware-scan.controller.js';
import { MaterialMalwareScanService } from './material-malware-scan.service.js';
import { MaterialStorageLifecycleService } from './material-storage-lifecycle.service.js';
import { MaterialMultipartUploadService } from './material-multipart-upload.service.js';
import { MaterialUploadUpkeepService } from './material-upload-upkeep.service.js';
import { OpenMaterialsController } from './open-materials.controller.js';
import { OpenMaterialsService } from './open-materials.service.js';

@Module({
  imports: [AuthModule, CourseAccessModule, UploadModule],
  controllers: [CourseMaterialsController, MaterialMalwareScanController, OpenMaterialsController],
  providers: [StandaloneMaterialGuard, CourseMaterialsService, MaterialMalwareScanService, MaterialStorageLifecycleService, MaterialMultipartUploadService, MaterialUploadUpkeepService, OpenMaterialsService],
  exports: [CourseMaterialsService, MaterialMalwareScanService, MaterialMultipartUploadService, MaterialStorageLifecycleService],
})
export class CourseMaterialsModule {}
