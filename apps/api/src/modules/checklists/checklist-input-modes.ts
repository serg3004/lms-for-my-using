import { BadRequestException } from '@nestjs/common';

import { loadVoicePolicy, type ChecklistInputMode } from '../../common/voice-policy.js';
import { PrismaService } from '../../database/prisma.service.js';

type Modes = { dictationMode?: ChecklistInputMode; voiceNotesMode?: ChecklistInputMode };

/**
 * PR 511: a checklist cannot switch on what the organization has switched off. Only a change is checked, so a checklist that
 * already says `on` can still be saved after the administrator turned the mode off (it is simply not available then).
 */
export async function assertInputModesAllowed(prisma: PrismaService, organizationId: string, input: Modes, current?: Modes) {
  const wantsDictation = input.dictationMode === 'on' && current?.dictationMode !== 'on';
  const wantsVoice = input.voiceNotesMode === 'on' && current?.voiceNotesMode !== 'on';
  if (!wantsDictation && !wantsVoice) return;
  const policy = await loadVoicePolicy(prisma, organizationId);
  if (wantsDictation && !policy.dictationEnabled) throw new BadRequestException('Dictation is turned off for the organization');
  if (wantsVoice && !policy.voiceNotesEnabled) throw new BadRequestException('Voice recording is turned off for the organization');
}
