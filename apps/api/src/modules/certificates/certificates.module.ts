import { Module } from '@nestjs/common';

import { DatabaseModule } from '../../database/database.module.js';
import { AuthModule } from '../auth/auth.module.js';
import { CertificateStandingService } from './certificate-standing.service.js';
import { CertificateCheckController } from './certificate-check.controller.js';
import { CertificateExpiryScheduler } from './certificate-expiry.scheduler.js';
import { CertificateFormService } from './certificate-form.service.js';
import { CertificatesController } from './certificates.controller.js';
import { CertificatesService } from './certificates.service.js';

@Module({
  imports: [DatabaseModule, AuthModule],
  controllers: [CertificatesController, CertificateCheckController],
  providers: [CertificatesService, CertificateFormService, CertificateStandingService, CertificateExpiryScheduler],
})
export class CertificatesModule {}
