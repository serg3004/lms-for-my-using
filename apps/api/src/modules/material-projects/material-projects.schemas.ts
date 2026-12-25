import { FOLDER_COLORS } from '@lms/shared/constants/folder-colors';
import { z } from 'zod';

const MEMBER_ROLES = ['editor', 'assigner', 'viewer'] as const;
const ITEM_KINDS = ['folder', 'course', 'path', 'longread', 'checklist', 'test', 'task', 'link', 'material'] as const;
const REF_TYPES = ['course', 'assessment', 'checklist', 'longread', 'material'] as const;

const name = z.string().trim().min(1).max(120);

export const createProjectSchema = z.object({ name });
export const updateProjectSchema = z.object({ name: name.optional(), orgAccess: z.enum(['none', 'view']).optional() })
  .refine((value) => value.name !== undefined || value.orgAccess !== undefined, { message: 'Nothing to change' });
export const addMemberSchema = z.object({ userId: z.guid(), role: z.enum(MEMBER_ROLES) });
export const updateMemberSchema = z.object({ role: z.enum(MEMBER_ROLES) });

const link = z.string().trim().max(2000).refine((value) => /^https?:\/\//i.test(value), { message: 'The address must start with http:// or https://' });

export const createItemSchema = z.object({
  kind: z.enum(ITEM_KINDS),
  title: name,
  parentId: z.guid().nullable().optional(),
  refType: z.enum(REF_TYPES).optional(),
  refId: z.guid().optional(),
  url: link.optional(),
  color: z.enum(FOLDER_COLORS).optional(),
}).refine((value) => (value.refType === undefined) === (value.refId === undefined), { message: 'refType and refId go together', path: ['refId'] })
  .refine((value) => value.kind !== 'link' || value.url !== undefined, { message: 'A link needs an address', path: ['url'] })
  .refine((value) => value.kind === 'link' || value.url === undefined, { message: 'Only a link has an address', path: ['url'] })
  .refine((value) => value.kind !== 'folder' || value.refId === undefined, { message: 'A folder has no object', path: ['refId'] })
  .refine((value) => value.kind === 'folder' || value.color === undefined, { message: 'Only a folder has a colour', path: ['color'] });

export const updateItemSchema = z.object({ title: name.optional(), parentId: z.guid().nullable().optional() })
  .refine((value) => value.title !== undefined || value.parentId !== undefined, { message: 'Nothing to change' });

export const itemsQuerySchema = z.object({ parentId: z.guid().optional(), search: z.string().trim().max(100).optional() });
export const candidatesQuerySchema = z.object({ search: z.string().trim().max(100).optional() });
