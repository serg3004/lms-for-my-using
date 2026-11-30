import { Module } from '@nestjs/common';

import { AuthModule } from '../auth/auth.module.js';
import { AI_PROVIDER } from './ai.provider.js';
import { createAiProvider } from './ai.providers.js';
import { AiController } from './ai.controller.js';
import { AiService } from './ai.service.js';

@Module({
  imports: [AuthModule],
  controllers: [AiController],
  providers: [{ provide: AI_PROVIDER, useFactory: () => createAiProvider() }, AiService],
  exports: [AiService],
})
export class AiModule {}
