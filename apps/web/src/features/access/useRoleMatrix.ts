import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { ApiClientError } from '../../shared/apiClient.js';
import { getRoleMatrix, saveRoleRights, type RoleColumn, type RoleMatrix } from '../../shared/api/roleRights.js';
import { changesOf, copyRights, standardRights, toDraft, type Draft } from './matrix.js';
import { roleName } from './model.js';

type State = { status: 'loading' } | { status: 'error'; forbidden: boolean } | { status: 'ready'; roles: RoleColumn[] };

/** A closed tab or a reload asks first while there is something not saved. */
function useLeaveWarning(dirty: boolean) {
  useEffect(() => {
    if (!dirty) return undefined;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);
}

/** The state of the matrix: what the server holds, the ticks on the screen and what differs between them. */
export function useRoleMatrix() {
  const { t } = useTranslation();
  const [state, setState] = useState<State>({ status: 'loading' });
  const [draft, setDraft] = useState<Draft>({});
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  const take = useCallback((matrix: RoleMatrix) => {
    setState({ status: 'ready', roles: matrix.roles });
    setDraft(toDraft(matrix.roles));
  }, []);
  useEffect(() => {
    getRoleMatrix().then(take).catch((error: unknown) => setState({ status: 'error', forbidden: error instanceof ApiClientError && error.status === 403 }));
  }, [take]);

  const roles = state.status === 'ready' ? state.roles : [];
  const changes = changesOf(roles, draft);
  const dirty = changes.length > 0;
  useLeaveWarning(dirty);
  const update = (next: Draft, text = '') => { setDraft(next); setMessage(text); };

  async function save() {
    setBusy(true); setMessage('');
    try {
      take(await saveRoleRights(changes));
      setMessage(t('access.matrix.saved'));
    } catch {
      setMessage(t('access.matrix.saveError'));
    } finally { setBusy(false); }
  }

  function copy(source: string, target: string) {
    const from = roles.find((role) => role.key === source);
    const to = roles.find((role) => role.key === target);
    if (!from || !to || from.key === to.key) { setMessage(t('access.matrix.same')); return; }
    update(copyRights(draft, from.key, to), t('access.matrix.copied', { from: roleName(t, from), to: roleName(t, to) }));
  }

  return {
    state, roles, draft, busy, dirty, update, save, copy,
    status: message || (dirty ? t('access.matrix.changed', { n: changes.length }) : t('access.matrix.allSaved')),
    cancel: () => update(toDraft(roles), t('access.matrix.cancelled')),
    reset: () => update(standardRights(draft), t('access.matrix.resetDone')),
  };
}
