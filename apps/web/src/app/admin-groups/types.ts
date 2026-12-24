import type { GroupRule } from '../../shared/api/org-structure-admin.js';

export type GroupStatus = 'active' | 'archived';

export type Group = {
  id: string;
  organizationId: string;
  name: string;
  slug: string;
  description: string | null;
  location: string | null;
  status: GroupStatus;
  isDynamic: boolean;
  rule: GroupRule | null;
  _count: { members: number };
  managers: Array<{ manager: { id: string; firstName: string; lastName: string } }>;
};
