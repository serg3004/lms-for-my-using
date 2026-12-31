import { randomBytes } from 'node:crypto';

import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';

import { codedError } from '../../common/coded-error.js';
import { PrismaService } from '../../database/prisma.service.js';
import { AuditLogService } from '../audit-log/public.js';
import { hashPassword, type CurrentUser } from '../auth/public.js';
import { UploadService } from '../upload/public.js';
import { PERSON_DATA, type PersonTable } from './person-data.js';

/** Never given out, whoever asks: what would let someone sign in as the person, or the address of a stored file. */
const SECRET = /password|hash|secret|token|recovery|^jti$|object_?key/i;
const MOST_ROWS = 5000;
const NAMES: Record<string, string> = { ru: 'Удалённый сотрудник', en: 'Deleted person', kk: 'Жойылған қызметкер', zh: '已删除员工' };
const ADDRESS_DOMAIN = '@anonymized.invalid';

type Row = Record<string, unknown>;

const open = (row: Row) => Object.fromEntries(Object.entries(row).filter(([name]) => !SECRET.test(name)));

/** The rows of one table that are about the person; table and column names come from the fixed map, never from a request. */
const condition = (entry: PersonTable, organizationId: string, userId: string) =>
  `${entry.global ? '' : `organization_id = '${organizationId}'::uuid and `}(${entry.columns.map((column) => `"${column}" = '${userId}'::uuid`).join(' or ')})`;

@Injectable()
export class UserDataService {
  constructor(private readonly prisma: PrismaService, private readonly storage: UploadService, private readonly auditLog: AuditLogService) {}

  private async person(actor: CurrentUser, userId: string) {
    // The identifier comes back from the database, so only a real one of this organization reaches the statements below.
    const person = await this.prisma.user.findFirst({ where: { id: userId, organizationId: actor.organizationId } });
    if (!person) throw new NotFoundException('User not found');
    return person;
  }

  /** Everything the organization keeps about one person, as they would be given it. */
  async export(actor: CurrentUser, userId: string) {
    const person = await this.person(actor, userId);
    const records: Record<string, Row[]> = {};
    for (const entry of PERSON_DATA) {
      const found = await this.prisma.$queryRawUnsafe<{ row: Row }[]>(`select to_jsonb(t) as row from "${entry.table}" t where ${condition(entry, actor.organizationId, person.id)} limit ${MOST_ROWS}`);
      if (found.length) records[entry.table] = found.map((item) => open(item.row));
    }
    await this.auditLog.record({ organizationId: actor.organizationId, actorId: actor.id, action: 'user.data_exported', targetType: 'user', targetId: person.id, summary: 'The data of a person was exported' });
    return { exportedAt: new Date().toISOString(), profile: open(person as unknown as Row), records };
  }

  private async assertMayForget(actor: CurrentUser, person: { id: string; status: string; accountIdentityId: string | null }) {
    if (person.id === actor.id) throw new ConflictException(codedError('CONFLICT', 'CANNOT_REMOVE_SELF', 'You cannot remove your own data here'));
    // Access is closed first, as a separate visible step; only then is there nothing left to lose by mistake.
    if (person.status === 'active') throw new ConflictException(codedError('CONFLICT', 'USER_STILL_ACTIVE', 'Block or archive the person first'));
    await this.assertNotOwner(person);
  }

  private async deleteFiles(organizationId: string, userId: string, photos: (string | null)[]) {
    const voice = await this.prisma.checklistVoiceNote.findMany({ where: { organizationId, createdBy: userId }, select: { objectKey: true } });
    // Files go first: if one fails, nothing in the database has changed and the same request can be repeated.
    for (const key of [...photos, ...voice.map((note) => note.objectKey)]) if (key) await this.storage.deleteObject(key);
  }

  private async eraseRecords(transaction: Prisma.TransactionClient, organizationId: string, userId: string) {
    for (const entry of PERSON_DATA.filter((item) => item.erase)) {
      await transaction.$executeRawUnsafe(`delete from "${entry.table}" where ${condition(entry, organizationId, userId)}`);
    }
    // The signature is a drawing by the person's own hand; the result it stood under stays.
    await transaction.checklistInstance.updateMany({ where: { organizationId, userId }, data: { signature: null, signerName: null } });
    const nowhere = { latitude: null, longitude: null, accuracyMeters: null };
    await transaction.checklistLocationCapture.updateMany({ where: { organizationId, capturedBy: userId }, data: nowhere });
    await transaction.checklistInstanceLocation.updateMany({ where: { organizationId, OR: [{ capturedBy: userId }, { instance: { userId } }] }, data: nowhere });
  }

  /** The audit keeps what happened; the name and the address written into its sentences go. */
  private async maskAudit(transaction: Prisma.TransactionClient, organizationId: string, words: string[]) {
    for (const word of words.filter((item) => item.length > 3)) {
      await transaction.$executeRaw`update audit_logs set summary = replace(summary, ${word}, '—') where organization_id = ${organizationId}::uuid and position(${word} in summary) > 0`;
      await transaction.$executeRaw`update audit_logs set metadata = replace(metadata::text, ${word}, '—')::jsonb where organization_id = ${organizationId}::uuid and position(${word} in metadata::text) > 0`;
    }
  }

  async accessTerm(actor: CurrentUser, userId: string) {
    const person = await this.person(actor, userId);
    return { until: person.accessUntil?.toISOString() ?? null, ticket: person.accessTicket };
  }

  /** Plan 28.17 (V9 037): access for a term, for one request; `until: null` takes the limit off. Never one's own, never the owner's. */
  async setAccessTerm(actor: CurrentUser, userId: string, { until, ticket }: { until: Date | null; ticket: string | null }) {
    const person = await this.person(actor, userId);
    if (person.id === actor.id) throw new ConflictException(codedError('CONFLICT', 'CANNOT_REMOVE_SELF', 'You cannot limit your own access'));
    await this.assertNotOwner(person);
    await this.prisma.user.update({ where: { id: person.id, organizationId: actor.organizationId }, data: { accessUntil: until, accessTicket: ticket } });
    // Sign-ins that are already open were not limited: the person signs in again, and that session ends with the term.
    if (until) await this.prisma.session.updateMany({ where: { userId: person.id, organizationId: actor.organizationId, revokedAt: null }, data: { revokedAt: new Date() } });
    await this.auditLog.record({
      organizationId: actor.organizationId, actorId: actor.id, action: until ? 'user.access_term_set' : 'user.access_term_cleared', targetType: 'user', targetId: person.id,
      summary: until ? 'Access was given for a term' : 'The term of access was taken off', ...(until ? { metadata: { until: until.toISOString(), ticket } } : {}),
    });
    return { until: until?.toISOString() ?? null, ticket };
  }

  private async assertNotOwner(person: { accountIdentityId: string | null }) {
    const owner = person.accountIdentityId ? await this.prisma.accountIdentity.findFirst({ where: { id: person.accountIdentityId, isOwner: true }, select: { id: true } }) : null;
    if (owner) throw new ConflictException(codedError('CONFLICT', 'ACCOUNT_OWNER', 'The account owner cannot be removed or limited'));
  }

  /**
   * Takes the person out of the records: name, contacts, photo, voice, places and sign-in go; results stay under an
   * anonymous name. `remove` also hides the card. Safe to repeat: the second run finds nothing left.
   */
  async forget(actor: CurrentUser, userId: string, remove: boolean) {
    const person = await this.person(actor, userId);
    await this.assertMayForget(actor, person);
    await this.deleteFiles(actor.organizationId, person.id, [person.photoObjectKey, person.photoThumbObjectKey]);
    const already = person.email.endsWith(ADDRESS_DOMAIN);
    const passwordHash = await hashPassword(randomBytes(32).toString('hex'));
    await this.prisma.$transaction(async (transaction) => {
      await this.eraseRecords(transaction, actor.organizationId, person.id);
      if (!already) await this.maskAudit(transaction, actor.organizationId, [person.email, `${person.firstName} ${person.lastName}`, `${person.lastName} ${person.firstName}`]);
      await transaction.user.update({
        where: { id: person.id, organizationId: actor.organizationId },
        data: {
          firstName: NAMES[person.locale] ?? NAMES['en']!, lastName: person.id.slice(0, 8), middleName: null, email: `removed-${person.id}${ADDRESS_DOMAIN}`, phone: null,
          position: null, shift: null, aboutMe: null, avatarColor: null, photoObjectKey: null, photoThumbObjectKey: null, photoMimeType: null, passwordHash,
          accountIdentityId: null, identityActivation: false, lastLoginAt: null, status: 'archived', ...(remove ? { deletedAt: person.deletedAt ?? new Date() } : {}),
        },
      });
    }, { timeout: 30_000 });
    await this.auditLog.record({ organizationId: actor.organizationId, actorId: actor.id, action: 'user.anonymized', targetType: 'user', targetId: person.id, summary: remove ? 'A person was anonymised and removed' : 'A person was anonymised' });
    return { id: person.id, removed: remove };
  }
}
