import { Controller, Get, UseGuards } from '@nestjs/common';

import { AuthGuard, Roles, RolesGuard, rolePolicies } from '../auth/public.js';
import { ChangelogService } from './changelog.service.js';

@Controller('changelog')
@UseGuards(AuthGuard, RolesGuard)
export class ChangelogController {
  constructor(private readonly changelogService: ChangelogService) {}

  /** "What's new" for administrators: every entry in all four languages; the page shows the language of the interface. */
  @Get()
  @Roles(...rolePolicies.changelogRead)
  async list() {
    return { items: await this.changelogService.list() };
  }
}
