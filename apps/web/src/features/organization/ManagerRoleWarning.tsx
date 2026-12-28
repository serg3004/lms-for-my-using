import { useTranslation } from 'react-i18next';

import { createMembership } from '../../shared/api/memberships.js';
import { Button } from '../../shared/ui.js';
import { personName } from './model.js';
import { useOrg } from './orgContext.js';

/**
 * Stage 28.9: a head or a deputy sees their team only with the role «Руководитель». Without it the screen says so and
 * gives the role on the spot.
 */
export function ManagerRoleWarning({ userId, className = '' }: { userId: string; className?: string }) {
  const { t } = useTranslation();
  const { index, act, organizationId } = useOrg();
  const person = index.personById.get(userId);
  if (!person || person.role === 'manager' || person.role === 'admin') return null;
  return (
    <div className={`og-warn ${className}`} role="status">
      <span>{t('org.roleWarning.text', { name: personName(person) })}</span>
      <Button onClick={() => { void act(() => createMembership({ organizationId, userId, role: 'manager' }), t('org.roleWarning.done')); }} size="sm" type="button" variant="secondary">{t('org.roleWarning.grant')}</Button>
    </div>
  );
}
