import { Controller, Get, Headers, Param, Query, Res } from '@nestjs/common';

import { PublicAccess } from '../auth/public.js';
import { BiExportService } from './bi-export.service.js';
import { reportLang } from './report-labels.js';
import { biDatasetSchema } from './reports.schemas.js';

/** Stage 27.13: the read-only door for BI tools (Power BI, Excel, Metabase): the key of the organization instead of a login. */
@Controller('bi')
export class BiPublicController {
  constructor(private readonly bi: BiExportService) {}

  @Get('export/:dataset')
  @PublicAccess()
  async exportDataset(
    @Param('dataset') dataset: string,
    @Query('format') format: string | undefined,
    @Query('lang') lang: string | undefined,
    @Headers('authorization') authorization: string | undefined,
    @Res({ passthrough: true }) response: { type(value: string): unknown },
  ) {
    const actor = await this.bi.actorForKey(authorization);
    const result = await this.bi.dataset(actor, biDatasetSchema.parse(dataset), reportLang(lang));
    if (format === 'csv') {
      response.type('text/csv; charset=utf-8');
      return result.csv;
    }
    return { dataset: result.dataset, head: result.head, rows: result.rows };
  }
}
