import { Body, Controller, HttpCode, Post } from '@nestjs/common';
import { z } from 'zod';

import { PublicAccess } from '../auth/public.js';
import { CertificateFormService } from './certificate-form.service.js';

const checkInput = z.object({ code: z.string().max(40) }).strict();

/** Stage 28.10: «is this certificate real?» — open to anyone, limited per address like the sign-in. */
@Controller('certificate-check')
export class CertificateCheckController {
  constructor(private readonly forms: CertificateFormService) {}

  @Post()
  @HttpCode(200)
  @PublicAccess()
  check(@Body() body: unknown) {
    return this.forms.verify(checkInput.parse(body).code);
  }
}
