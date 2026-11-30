import { Body, Controller, Get, Header, Param, ParseUUIDPipe, Post, Req, StreamableFile, UploadedFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { createReadStream } from 'node:fs';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { diskStorage } from 'multer';
import { z } from 'zod';

import { AuthGuard, Roles, RolesGuard, rolePolicies, type AuthenticatedRequest } from '../auth/public.js';
import { MAX_EXCHANGE_BYTES, exchangeError } from './longread-exchange-format.js';
import { LongreadExchangeService } from './longread-exchange.service.js';

const codeSchema = z.object({ code: z.string().trim().length(32) }).strict();

@Controller('longreads')
@UseGuards(AuthGuard, RolesGuard)
export class LongreadExchangeController {
  constructor(private readonly exchange: LongreadExchangeService) {}

  @Get(':id/exchange/export')
  @Roles(...rolePolicies.lessonsCreate)
  @Header('Cache-Control', 'private, no-store')
  async exportFile(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) {
    const directory = await mkdtemp(join(tmpdir(), 'lms-longread-export-'));
    const path = join(directory, 'draft.longread');
    const cleanup = () => rm(directory, { recursive: true, force: true });
    try {
      const length = await this.exchange.exportTo(id, req.currentUser!, path);
      const stream = createReadStream(path);
      stream.once('close', () => void cleanup().catch(() => undefined));
      return new StreamableFile(stream, {
        type: 'application/octet-stream', disposition: 'attachment; filename="draft.longread"', length,
      });
    } catch (error) {
      await cleanup();
      throw error;
    }
  }

  @Post(':id/exchange/code')
  @Roles(...rolePolicies.lessonsCreate)
  @Header('Cache-Control', 'private, no-store')
  issueCode(@Param('id', ParseUUIDPipe) id: string, @Req() req: AuthenticatedRequest) {
    return this.exchange.issueCode(id, req.currentUser!);
  }

  @Post('exchange/import')
  @Roles(...rolePolicies.lessonsCreate)
  @UseInterceptors(FileInterceptor('file', {
    storage: diskStorage({ destination: tmpdir() }),
    limits: { fileSize: MAX_EXCHANGE_BYTES + 1, files: 1, fields: 0 },
  }))
  async importFile(@UploadedFile() file: Express.Multer.File | undefined, @Req() req: AuthenticatedRequest) {
    if (!file) throw exchangeError('invalidFile');
    try {
      return await this.exchange.importFile(file.path, req.currentUser!);
    } finally {
      await rm(file.path, { force: true });
    }
  }

  @Post('exchange/redeem')
  @Roles(...rolePolicies.lessonsCreate)
  redeemCode(@Body() body: unknown, @Req() req: AuthenticatedRequest) {
    const input = codeSchema.safeParse(body);
    if (!input.success) throw exchangeError('invalidCode');
    return this.exchange.redeemCode(input.data.code, req.currentUser!);
  }
}
