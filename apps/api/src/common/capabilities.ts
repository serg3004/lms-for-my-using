import type { PrismaService } from '../database/prisma.service.js';

/**
 * Plan 28.19 (V9 025): the one list of the sections an organization switches on or off. A switch says whether a section
 * works in the organization. It gives nobody a right (roles and object access still decide), and turning it off deletes
 * nothing. A new `…Enabled` column of the organization belongs here: `capabilities.spec.ts` fails without it.
 */
export const organizationCapabilities = {
  longreads: 'longreadEnabled',
  customRoles: 'customRolesEnabled',
  telegramDelivery: 'telegramDeliveryEnabled',
  qrLogin: 'qrLoginEnabled',
  dictation: 'dictationEnabled',
  voiceNotes: 'voiceNotesEnabled',
} as const;

export type Capability = keyof typeof organizationCapabilities;

export async function hasCapability(prisma: Pick<PrismaService, 'organization'>, organizationId: string, capability: Capability): Promise<boolean> {
  const column = organizationCapabilities[capability];
  const organization = await prisma.organization.findFirst({ where: { id: organizationId }, select: { [column]: true } });
  return (organization as Record<string, unknown> | null)?.[column] === true;
}
