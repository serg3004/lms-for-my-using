import { hasNoEmail } from '../../common/no-email.js';
import { EMPLOYEE_NUMBER_KEY } from '../auth/public.js';
import type { TeamScopeActor } from '../manager-team-scope/public.js';
import type { CustomFieldValues, FieldViewer, FieldWrite } from '../user-fields/public.js';
import { type ImportRole } from './user-import.js';
import { CreateUserInput } from './users.schemas.js';

/** PR 499: what a person may see of custom fields on others: an administrator everything, any other reader the manager view. */
export function viewerOf(actor: TeamScopeActor): FieldViewer {
  return actor.roles.includes('admin') ? 'admin' : 'manager';
}

export type ImportUserData = Omit<CreateUserInput, 'organizationId' | 'password' | 'locale' | 'timezone'> & { password?: string | undefined; locale?: string | undefined; timezone?: string | undefined };

export type ImportRowStatus = 'created' | 'valid' | 'skipped';

export type ImportRowReport = {
  index: number;
  email: string | null;
  status: ImportRowStatus;
  userId: string | null;
  errors: string[];
  /** PR 492: the row has no password, so the person gets an email invitation. */
  invited?: boolean;
  /** PR 492: whether the invitation mail was sent; false means the link must be passed on by hand. */
  invitationDelivered?: boolean;
  /** Stage 28.9: the position of the row is not in the catalog, or the person has no department to hold it in: its courses will not be assigned. */
  note?: 'position_unknown' | 'position_without_department';
};

export type ImportRow = {
  index: number;
  data: ImportUserData | null;
  report: ImportRowReport;
  /** PR 492: department and role named in the row itself; they win over the batch values. */
  departmentId?: string | null;
  role?: ImportRole;
  /** Stage 28.9: the catalog position the row names. */
  positionId?: string;
  /** PR 499: custom field values of the row and, once validated, what is written for them. */
  customFields?: CustomFieldValues;
  fieldWrites?: FieldWrite[];
  /** PR 501: the person sets their own password at the activation screen (the row has no mailbox or no invitation is wanted). */
  activateByIdentity?: boolean;
};

/** PR 501: how an audit line names a user; a placeholder address says nothing, so the name is used. */
export function userLabel(user: { email: string; firstName: string; lastName: string }): string {
  return hasNoEmail(user.email) ? `${user.lastName} ${user.firstName} (no email)` : user.email;
}

/** PR 501: whether `customFields` carries a non-empty employee number. */
export function hasEmployeeNumber(customFields: CustomFieldValues | undefined): boolean {
  const value = customFields?.[EMPLOYEE_NUMBER_KEY];
  return typeof value === 'string' ? value.trim() !== '' : typeof value === 'number';
}
