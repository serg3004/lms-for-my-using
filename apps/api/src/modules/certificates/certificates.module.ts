import { Module } from '@nestjs/common';

import { DatabaseModule } from '../../database/database.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { CertificateStandingService } from './certificate-standing.service.js';
import { CertificateExpiryScheduler } from './certificate-expiry.scheduler.js';
import { CertificatesController } from './certificates.controller.js';
import { CertificatesService } from './certificates.service.js';

@Module({
  imports: [DatabaseModule, AuthModule],
  controllers: [CertificatesController],
  providers: [CertificatesService, CertificateStandingService, CertificateExpiryScheduler],
})
export class CertificatesModule {}
