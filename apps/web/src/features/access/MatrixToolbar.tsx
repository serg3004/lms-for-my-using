import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import type { RoleColumn } from '../../shared/api/roleRights.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { Button } from '../../shared/ui.js';
import { roleName } from './model.js';

/** The search of a right and «Скопировать»: the rights of one role onto another. */
export function MatrixToolbar({ roles, query, onQuery, onCopy }: { roles: RoleColumn[]; query: string; onQuery: (value: string) => void; onCopy: (from: string, to: string) => void }) {
  const { t } = useTranslation();
  const [source, setSource] = useState('manager');
  const [target, setTarget] = useState('instructor');
  return (
    <div className="ac-toolbar">
      <label className="ac-search"><LineIcon name="search" size={16} /><input aria-label={t('access.matrix.search')} onChange={(event) => onQuery(event.target.value)} placeholder={t('access.matrix.search')} type="search" value={query} /></label>
      <div className="ac-copy">
        <span>{t('access.matrix.copy')}</span>
        <select aria-label={t('access.matrix.copyFrom')} onChange={(event) => setSource(event.target.value)} value={source}>
          {roles.map((role) => <option key={role.key} value={role.key}>{roleName(t, role)}</option>)}
        </select>
        <span aria-hidden="true">→</span>
        <select aria-label={t('access.matrix.copyTo')} onChange={(event) => setTarget(event.target.value)} value={target}>
          {roles.filter((role) => role.key !== 'admin').map((role) => <option key={role.key} value={role.key}>{roleName(t, role)}</option>)}
        </select>
        <Button onClick={() => onCopy(source, target)} type="button" variant="secondary">{t('access.matrix.copyButton')}</Button>
      </div>
    </div>
  );
}
