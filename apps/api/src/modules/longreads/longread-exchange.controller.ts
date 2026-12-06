import { Body, Controller, Get, Header, Param, ParseUUIDPipe, Post, Req, StreamableFile, UseGuards, UseInterceptors } from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { constants, createReadStream, createWriteStream } from 'node:fs';
import { mkdtemp, open, rm, type FileHandle } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import type { StorageEngine } from 'multer';
import { z } from 'zod';

import { AuthGuard, Roles, RolesGuard, rolePolicies, type AuthenticatedRequest } from '../auth/public.js';
import { MAX_EXCHANGE_BYTES, exchangeError } from './longread-exchange-format.js';
import { LongreadEntityService } from './longread-entity.service.js';
import { LongreadExchangeService } from './longread-exchange.service.js';

const codeSchema = z.object({ code: z.string().trim().length(32) }).strict();
type ExchangeUpload = { file: FileHandle; directory: string; size: number };
const uploads = new WeakMap<object, ExchangeUpload>();

async function storeUpload(stream: Readable): Promise<ExchangeUpload> {
  const directory = await mkdtemp(join(tmpdir(), 'lms-longread-import-'));
  try {
    const path = join(directory, 'draft.longread');
    const destination = createWriteStream(path, { flags: 'wx', mode: 0o600 });
    await pipeline(stream, destination);
    const file = await open(path, constants.O_RDONLY | constants.O_NOFOLLOW);
    return { file, directory, size: destination.bytesWritten };
  } catch (error) {
    await rm(directory, { recursive: true, force: true });
    throw error;
  }
}

async function removeUpload(req: object) {
  const upload = uploads.get(req);
  if (!upload) return;
  uploads.delete(req);
  try {
    await upload.file.close();
  } finally {
    await rm(upload.directory, { recursive: true, force: true });
  }
}

const exchangeUpload: StorageEngine = {
  _handleFile(req, file, callback) {
    void storeUpload(file.stream).then((upload) => {
      uploads.set(req, upload);
      callback(null, { size: upload.size });
    }, callback);
  },
  _removeFile(req, _file, callback) {
    void removeUpload(req).then(() => callback(null), callback);
  },
};

@Controller('longreads')
@UseGuards(AuthGuard, RolesGuard)
export class LongreadExchangeController {
  constructor(private readonly exchange: LongreadExchangeService, private readonly entities: LongreadEntityService) {}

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

  /** PR 637: «Copy» in the library. The title of the copy comes from the page (it is written in the language of the person). */
  @Post(':id/copy')
  @Roles(...rolePolicies.lessonsCreate)
  @Header('Cache-Control', 'private, no-store')
  async copy(@Param('id', ParseUUIDPipe) id: string, @Body() body: unknown, @Req() req: AuthenticatedRequest) {
    const input = z.object({ title: z.string().trim().min(1).max(200) }).strict().parse(body);
    await this.entities.assertAuthor(id, req.currentUser!);
    return this.exchange.copyOf(id, req.currentUser!, input.title);
  }

  @Post('exchange/import')
  @Roles(...rolePolicies.lessonsCreate)
  @UseInterceptors(FileInterceptor('file', {
    storage: exchangeUpload,
    limits: { fileSize: MAX_EXCHANGE_BYTES + 1, files: 1, fields: 0 },
  }))
  async importFile(@Req() req: AuthenticatedRequest) {
    const upload = uploads.get(req);
    if (!upload) throw exchangeError('invalidFile');
    try {
      return await this.exchange.importFile(upload.file, req.currentUser!);
    } finally {
      await removeUpload(req);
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
