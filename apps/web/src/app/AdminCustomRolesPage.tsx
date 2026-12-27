import { useSearchParams } from 'react-router-dom';

import { PermissionMatrix } from '../features/access/PermissionMatrix.js';
import { CustomRolesDetail } from '../features/admin-custom-roles/CustomRolesDetail.js';

/** Stage 28.9: «Роли и права» is the matrix of the reference; `?role=` opens the fine tuning of one custom role. */
export function AdminCustomRolesPage() {
  const [params] = useSearchParams();
  const role = params.get('role');
  return role ? <CustomRolesDetail initialRoleId={role} /> : <PermissionMatrix highlight={params.get('hl') ?? ''} />;
}
