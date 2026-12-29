import { BadRequestException, ConflictException } from '@nestjs/common';
import type { PrismaService } from '../../database/prisma.service.js';

/** Plan 28.11 (9): the checked person draws a signature on the screen; it is kept as a small PNG data URL. */
const SIGNATURE = /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/;
const MAX_SIGNATURE_LENGTH = 60_000;

export const UNSIGNED = { signature: null, signerName: null, signedAt: null } as const;
export const SIGNATURE_SELECT = { signature: true, signerName: true, signedAt: true } as const;
export const presentSignature = (row: { signature?: string | null; signerName?: string | null; signedAt?: Date | null }) =>
  ({ signature: row.signature ?? null, signerName: row.signerName ?? null, signedAt: row.signedAt ?? null });

export async function saveSignature(prisma: PrismaService, instanceId: string, organizationId: string, input: { signature: string; signerName: string }) {
  if (!SIGNATURE.test(input.signature) || input.signature.length > MAX_SIGNATURE_LENGTH) throw new BadRequestException('The signature must be a small PNG picture');
  await prisma.checklistInstance.updateMany({ where: { id: instanceId, organizationId }, data: { signature: input.signature, signerName: input.signerName, signedAt: new Date() } });
}

export type ReportSignature = { image: string; signerName: string; signedAt: Date | null };
export const reportSignature = (row: { signature?: string | null; signerName?: string | null; signedAt?: Date | null }): ReportSignature | null =>
  (row.signature ? { image: row.signature, signerName: row.signerName ?? '', signedAt: row.signedAt ?? null } : null);

/** A signature confirms what was on the sheet: a changed answer asks for it again. */
export async function clearSignature(prisma: PrismaService, instanceId: string, organizationId: string) {
  await prisma.checklistInstance.updateMany({ where: { id: instanceId, organizationId, signature: { not: null } }, data: UNSIGNED });
}

export async function assertSigned(prisma: PrismaService, instanceId: string, organizationId: string, required: boolean | undefined) {
  if (!required) return;
  const signed = await prisma.checklistInstance.findFirst({ where: { id: instanceId, organizationId, signature: { not: null } }, select: { id: true } });
  if (!signed) throw new ConflictException({ message: 'The sheet has to be signed before it is finished', signatureRequired: true });
}

/** A session is completed inside its own transaction; the rule is read from the frozen copy of the sheet. */
export async function assertSessionSigned(client: Pick<PrismaService, 'checklistInstance'>, instanceId: string, organizationId: string) {
  const instance = await client.checklistInstance.findFirst({ where: { id: instanceId, organizationId }, select: { templateSnapshot: true, signature: true } });
  const snapshot = instance?.templateSnapshot as { checklist?: { signatureRequired?: boolean } } | null | undefined;
  if (snapshot?.checklist?.signatureRequired && !instance?.signature) throw new ConflictException({ message: 'The sheet has to be signed before it is finished', signatureRequired: true });
}
