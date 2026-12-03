import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module.js';
import { ChangelogController } from './changelog.controller.js';
import { ChangelogService } from './changelog.service.js';

@Module({
  imports: [AuthModule],
  controllers: [ChangelogController],
  providers: [ChangelogService],
})
export class ChangelogModule {}
