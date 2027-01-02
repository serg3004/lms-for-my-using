import { Injectable } from '@nestjs/common';

import { AdminHomeService } from './admin-home.service.js';
import { BiExportService } from './bi-export.service.js';
import { ProgressReportService } from './progress-report.service.js';
import { ReportLibraryService } from './report-library.service.js';
import { ShellCountersService } from './shell-counters.service.js';

/** The services behind the parts of /reports other than the summary and the course analytics. */
@Injectable()
export class ReportsTools {
  constructor(
    readonly progress: ProgressReportService,
    readonly library: ReportLibraryService,
    readonly home: AdminHomeService,
    readonly bi: BiExportService,
    readonly shellCounters: ShellCountersService,
  ) {}
}
