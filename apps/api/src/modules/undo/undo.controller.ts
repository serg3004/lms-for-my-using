import { Controller, HttpCode, Param, ParseUUIDPipe, Post, Req, UseGuards } from '@nestjs/common';

import { AuthenticatedAccess, AuthGuard, type AuthenticatedRequest } from '../auth/public.js';
import { UndoService } from './undo.service.js';

/** «Отменить» after a deletion: only the person who deleted, once, within ten minutes. */
@Controller('undo')
@UseGuards(AuthGuard)
export class UndoController {
  constructor(private readonly service: UndoService) {}

  @Post(':id')
  @AuthenticatedAccess()
  @HttpCode(200)
  async undo(@Param('id', ParseUUIDPipe) id: string, @Req() request: AuthenticatedRequest) {
    const user = request.currentUser!;
    await this.service.undo(id, user.organizationId, user.id);
    return { status: 'restored' as const };
  }
}
