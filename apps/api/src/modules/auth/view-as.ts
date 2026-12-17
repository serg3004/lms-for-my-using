import { ForbiddenException, NotFoundException } from '@nestjs/common';
import { SignJWT, jwtVerify } from 'jose';

import { getJwtSecret } from '../../config/env.js';
import type { PrismaService } from '../../database/prisma.service.js';
import type { CurrentUser, UserRole } from './auth.schemas.js';

/**
 * Stage 27.7: "view as" for an administrator. The administrator keeps their own session and asks for a short-lived view token
 * for one colleague; with that token in the `x-view-as` header the API answers GET requests the way it would for that person
 * (their roles, their data) and refuses everything else. Start and end are written to the audit log.
 */
export const viewAsHeaderName = 'x-view-as';
export const viewAsLifetimeMinutes = 30;
const viewAsType = 'view-as';
const algorithm = 'HS256';

type ViewAsClaims = { actorId: string; targetId: string; organizationId: string };

const key = () => new TextEncoder().encode(getJwtSecret());

export function viewAsReadOnlyBody() {
  return { error: { code: 'FORBIDDEN', message: 'View-only mode: nothing can be changed', details: [{ code: 'VIEW_AS_READ_ONLY', message: 'View-only mode: nothing can be changed' }] } };
}

function viewAsEndedBody() {
  return { error: { code: 'FORBIDDEN', message: 'The view-only session ended', details: [{ code: 'VIEW_AS_ENDED', message: 'The view-only session ended' }] } };
}

export function viewAsTokenFrom(headers: { 'x-view-as'?: string | string[] | undefined }): string | undefined {
  const value = headers[viewAsHeaderName];
  const first = Array.isArray(value) ? value[0] : value;
  return first?.trim() || undefined;
}

export function isViewAsReadMethod(method: string | undefined) {
  const verb = (method ?? 'GET').toUpperCase();
  return verb === 'GET' || verb === 'HEAD';
}

async function sign(claims: ViewAsClaims) {
  const expiresAt = new Date(Date.now() + viewAsLifetimeMinutes * 60_000);
  const token = await new SignJWT({ typ: viewAsType, actorId: claims.actorId, organizationId: claims.organizationId })
    .setProtectedHeader({ alg: algorithm })
    .setSubject(claims.targetId)
    .setIssuedAt()
    .setExpirationTime(expiresAt)
    .sign(key());
  return { token, expiresAt };
}

async function verify(token: string): Promise<ViewAsClaims> {
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: [algorithm] });
    if (payload['typ'] !== viewAsType || typeof payload.sub !== 'string' || typeof payload['actorId'] !== 'string' || typeof payload['organizationId'] !== 'string') throw new Error('claims');
    return { actorId: payload['actorId'], targetId: payload.sub, organizationId: payload['organizationId'] };
  } catch {
    throw new ForbiddenException(viewAsEndedBody());
  }
}

export class ViewAs {
  constructor(
    private readonly prisma: PrismaService,
    private readonly loadUser: (id: string, organizationId: string) => Promise<CurrentUser | null>,
  ) {}

  /** The built-in administrator role only: a custom role or a view-only session cannot open another person's view. */
  async start(actor: CurrentUser, targetId: string) {
    if (actor.viewAs || actor.kiosk || actor.inspector || !actor.roles.includes('admin' satisfies UserRole)) throw new ForbiddenException({ error: { code: 'FORBIDDEN', message: 'Only an administrator can view as another person' } });
    if (targetId === actor.id) throw new ForbiddenException({ error: { code: 'FORBIDDEN', message: 'Choose another person' } });
    const target = await this.loadUser(targetId, actor.organizationId);
    if (!target) throw new NotFoundException('User not found');
    const { token, expiresAt } = await sign({ actorId: actor.id, targetId, organizationId: actor.organizationId });
    await this.audit(actor, target, 'user.view_as_started', `${actor.email} opened the view of ${target.email} (view only)`);
    return { viewAsToken: token, expiresAt: expiresAt.toISOString(), user: this.mark(target, actor) };
  }

  async end(actor: CurrentUser, token: string | undefined) {
    if (!token) return { ended: false };
    const claims = await verify(token);
    if (claims.actorId !== actor.id) throw new ForbiddenException(viewAsEndedBody());
    const target = await this.loadUser(claims.targetId, claims.organizationId);
    if (target) await this.audit(actor, target, 'user.view_as_ended', `${actor.email} closed the view of ${target.email}`);
    return { ended: true };
  }

  /** The person the token names, seen by `actor`; refuses a token of another administrator, another organization or a gone person. */
  async resolve(actor: CurrentUser, token: string): Promise<CurrentUser> {
    const claims = await verify(token);
    if (claims.actorId !== actor.id || claims.organizationId !== actor.organizationId || !actor.roles.includes('admin')) throw new ForbiddenException(viewAsEndedBody());
    const target = await this.loadUser(claims.targetId, claims.organizationId);
    if (!target) throw new ForbiddenException(viewAsEndedBody());
    return this.mark(target, actor);
  }

  private mark(target: CurrentUser, actor: CurrentUser): CurrentUser {
    return { ...target, viewAs: { actorId: actor.id, actorName: [actor.firstName, actor.lastName].filter(Boolean).join(' ') || actor.email } };
  }

  private async audit(actor: CurrentUser, target: CurrentUser, action: 'user.view_as_started' | 'user.view_as_ended', summary: string) {
    await this.prisma.auditLog.create({ data: { organizationId: actor.organizationId, actorId: actor.id, action, targetType: 'user', targetId: target.id, summary, metadata: { readOnly: true } } });
  }
}
