import { Inject, Injectable } from '@nestjs/common';

import { currentTime } from '../../common/clock.js';
import { isBrevoConfigured } from '../../common/mail/brevo.js';
import { isResendConfigured } from '../../common/mail/resend.js';
import { isSmtpConfigured } from '../../common/mail/smtp.js';
import { PrismaService } from '../../database/prisma.service.js';
import { BACKGROUND_JOB_BACKEND, type BackgroundJobBackend } from '../background-jobs/public.js';
import type { TeamScopeActor } from '../manager-team-scope/public.js';
import { UploadService } from '../upload/public.js';

type Actor = TeamScopeActor;
type SystemCheckState = 'ok' | 'warn' | 'error' | 'off';
export type SystemCheck = { key: 'api' | 'database' | 'storage' | 'mail' | 'antivirus' | 'jobs'; state: SystemCheckState; ms?: number; detail?: string };

@Injectable()
export class SystemStatusService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly upload: UploadService,
    @Inject(BACKGROUND_JOB_BACKEND) private readonly jobs: BackgroundJobBackend,
  ) {}

  /** The "system state" card: every check is quick and one failing check never fails the page. */
  async systemStatus(actor: Actor): Promise<{ checkedAt: string; checks: SystemCheck[] }> {
    void actor;
    const timed = async (run: () => Promise<SystemCheckState | { state: SystemCheckState; detail?: string }>): Promise<{ state: SystemCheckState; ms: number; detail?: string }> => {
      const started = Date.now();
      try {
        const result = await run();
        const state = typeof result === 'string' ? result : result.state;
        return { state, ms: Date.now() - started, ...(typeof result === 'string' || !result.detail ? {} : { detail: result.detail }) };
      } catch {
        return { state: 'error', ms: Date.now() - started };
      }
    };
    const [database, storage, jobs] = await Promise.all([
      timed(async () => { await this.prisma.$queryRaw`SELECT 1`; return 'ok'; }),
      timed(async () => ((await this.upload.checkReadiness()) === 'ok' ? 'ok' : 'off')),
      timed(async () => {
        const status = await this.jobs.getOperationalStatus();
        if (status.status === 'disabled') return 'off';
        return { state: status.failed + status.deadLetter > 0 ? 'warn' : 'ok', detail: `${status.waiting + status.active}` };
      }),
    ]);
    const mail: SystemCheckState = isResendConfigured() || isBrevoConfigured() || isSmtpConfigured() ? 'ok' : 'off';
    const antivirus: SystemCheckState = (process.env['MALWARE_SCANNER_URL'] && process.env['MALWARE_SCANNER_CALLBACK_SECRET']) || process.env['MALWARE_SCANNER_MODE'] === 'builtin' ? 'ok' : 'off';
    return {
      checkedAt: currentTime().toISOString(),
      checks: [
        { key: 'api', state: 'ok', ms: 0 },
        { key: 'database', ...database },
        { key: 'storage', ...storage },
        { key: 'mail', state: mail },
        { key: 'antivirus', state: antivirus },
        { key: 'jobs', ...jobs },
      ],
    };
  }
}
