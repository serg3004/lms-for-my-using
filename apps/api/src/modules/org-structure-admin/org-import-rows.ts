import type { Prisma } from '@prisma/client';

import type { PrismaService } from '../../database/prisma.service.js';

export const DEPARTMENT_COLUMNS = ['code','name','parentCode','typeCode','sortOrder','directManagerMode','functionalManagerMode','directManagerUserIds','functionalManagerUserIds'] as const;
export const MEMBERSHIP_COLUMNS = ['userId','departmentCode','membershipType','positionCode','effectiveFrom'] as const;
export const CLEAR = '__CLEAR__';
export const ROOT = '__ROOT__';
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type Row = Record<string, string>;
export type Db = Prisma.TransactionClient | PrismaService;
export type ValidationError = { row: number; field: string; message: string };
export type Problem = { field: string; message: string };
export type ImportContext = { organizationId: string; actorId: string; operationId: string };
