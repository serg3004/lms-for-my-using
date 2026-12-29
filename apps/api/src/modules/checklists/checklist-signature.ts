import { BadRequestException, ConflictException } from '@nestjs/common';
import type { PrismaService } from '../../database/prisma.service.js';

/** Plan 28.11 (9): the checked person draws a signature on the screen; it is kept as a small PNG data URL. */
const SIGNATURE = /^data:image\/png;base64,[A-Za-z0-9+/]+={0,2}$/;
export const MAX_SIGNATURE_LENGTH = 60_000;

export async function saveSignature(prisma: PrismaService, instanceId: string, organizationId: string, input: { signature: string; signerName: string }) {
  if (!SIGNATURE.test(input.signature) || input.signature.length > MAX_SIGNATURE_LENGTH) throw new BadRequestException('The signature must be a small PNG picture');
  await prisma.checklistInstance.updateMany({ where: { id: instanceId, organizationId }, data: { signature: input.signature, signerName: input.signerName, signedAt: new Date() } });
}

export async function clearSignature(prisma: PrismaService, instanceId: string, organizationId: string) {
  await prisma.checklistInstance.updateMany({ where: { id: instanceId, organizationId, signature: { not: null } }, data: { signature: null, signerName: null, signedAt: null } });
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
