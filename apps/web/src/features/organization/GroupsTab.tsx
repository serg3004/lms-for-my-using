import { useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';
import type { TFunction } from 'i18next';

import { GroupFormDialog, useGroupForm } from '../../app/admin-groups/GroupFormDialog.js';
import { GroupMembersDialog } from '../../app/admin-groups/GroupMembersDialog.js';
import { EMPTY_RULE_FORM, ruleFormFromGroup, ruleFromForm } from '../../app/admin-groups/GroupRuleFields.js';
import { buildCreateGroupPayload, buildUpdateGroupPayload, initialCreateFormState, initialEditFormState, resolveGroupSaveErrorMessage, validateGroupName } from '../../app/admin-groups/model.js';
import type { Group } from '../../app/admin-groups/types.js';
import { ApiClientError, apiRequest } from '../../shared/apiClient.js';
import { syncDynamicGroup } from '../../shared/api/org-structure-admin.js';
import { listPositions } from '../../shared/api/positions.js';
import type { UserSummary } from '../../shared/api/types.js';
import { ConfirmDialog } from '../../shared/ConfirmDialog.js';
import { hasValidationErrors } from '../../shared/formValidation.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { slugify } from '../../shared/slugify.js';
import { Avatar, Button } from '../../shared/ui.js';
import { useAsyncData } from '../../shared/useAsyncData.js';
import type { OrgIndex } from './model.js';
import { useOrg } from './orgContext.js';

const FACES = 7;
type GroupCardData = { groups: Group[]; faces: Map<string, UserSummary[]>; positions: Map<string, string> };

async function loadGroups(): Promise<GroupCardData> {
  const [groups, positions] = await Promise.all([apiRequest<Group[]>('/groups'), listPositions({ pageSize: 100 })]);
  const faces = await Promise.all(groups.slice(0, 30).map(async (group) => [group.id, await apiRequest<UserSummary[]>(`/groups/${group.id}/members`)] as const));
  return { groups, faces: new Map(faces), positions: new Map(positions.items.map((item) => [item.id, item.title])) };
}

function ruleText(t: TFunction, group: Group, index: OrgIndex, positions: Map<string, string>): string {
  const rule = group.rule ?? {};
  return [
    rule.departmentId ? t('org.groups.ruleDepartment', { name: index.byId.get(rule.departmentId)?.name ?? '—' }) : '',
    rule.positionId ? t('org.groups.rulePosition', { name: positions.get(rule.positionId) ?? '—' }) : '',
    rule.role ? t('org.groups.ruleRole', { name: t(`org.role.${rule.role}`) }) : '',
    rule.hiredWithinDays ? t('org.groups.ruleHired', { days: rule.hiredWithinDays }) : '',
  ].filter(Boolean).join(', ') || t('org.groups.ruleAll');
}

/** The create and edit windows of a group. */
function useGroupWindows(refresh: () => Promise<void>) {
  const { t } = useTranslation();
  const { organizationId } = useOrg();
  const fields = useGroupForm();
  const [target, setTarget] = useState<Group | 'new' | null>(null);

  function open(group: Group | 'new') {
    if (group === 'new') fields.reset({ ...initialCreateFormState(), status: 'active' }, EMPTY_RULE_FORM);
    else fields.reset(initialEditFormState(group), ruleFormFromGroup(group));
    setTarget(group);
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!target) return;
    const { form, rule } = fields;
    const errors = validateGroupName(form.name.trim(), t('admin.groups.nameRequired', 'Name is required.'));
    fields.setErrors(hasValidationErrors(errors) ? errors : {});
    if (hasValidationErrors(errors)) return;
    fields.setState({ status: 'saving' });
    const body = target === 'new'
      ? { ...buildCreateGroupPayload(organizationId, slugify(form.name.trim()), form), ...(rule.dynamic ? { isDynamic: true, rule: ruleFromForm(rule) } : {}) }
      : { ...buildUpdateGroupPayload(form), isDynamic: rule.dynamic, rule: rule.dynamic ? ruleFromForm(rule) : null };
    try {
      await apiRequest(target === 'new' ? '/groups' : `/groups/${encodeURIComponent(target.id)}`, { method: target === 'new' ? 'POST' : 'PATCH', body: JSON.stringify(body) });
      setTarget(null);
      await refresh();
    } catch (error) {
      const status = error instanceof ApiClientError ? error.status : undefined;
      fields.setState({ status: 'error', message: resolveGroupSaveErrorMessage(status, t('admin.groups.groupExists', 'A group with this name already exists.'), t('admin.groups.saveError', 'Unable to save the group.')) });
    }
  }

  const dialog = (
    <GroupFormDialog
      fields={fields}
      idPrefix="group"
      onClose={() => setTarget(null)}
      onSubmit={(event) => { void submit(event); }}
      open={target !== null}
      submitLabel={t('admin.groups.save', 'Save')}
      title={target === 'new' ? t('admin.groups.createDialogTitle', 'New group') : t('admin.groups.editDialogTitle', 'Edit group')}
      withStatus={target !== 'new'}
    />
  );
  return { open, dialog };
}

function GroupCard({ group, data, onMembers, onEdit, onArchive, onSync }: { group: Group; data: GroupCardData; onMembers: () => void; onEdit: () => void; onArchive: () => void; onSync: () => void }) {
  const { t } = useTranslation();
  const { index } = useOrg();
  const faces = data.faces.get(group.id) ?? [];
  return (
    <section className="hd-card">
      <header className="og-head">
        <span aria-hidden="true" className="og-mark"><LineIcon name={group.isDynamic ? 'bot' : 'users'} size={18} /></span>
        <div><h2>{group.name}</h2><small>{t('org.groups.count', { count: group._count.members })}{group.status === 'archived' ? ` · ${t('org.types.archived')}` : ''}</small></div>
        {group.isDynamic ? <span className="hd-badge">{t('org.groups.auto')}</span> : null}
      </header>
      <div className="og-body">
        {group.isDynamic ? <p className="og-muted">{t('org.groups.builds', { rule: ruleText(t, group, index, data.positions) })}</p> : null}
        <div className="og-faces">
          {faces.slice(0, FACES).map((person) => <Avatar firstName={person.firstName} key={person.id} lastName={person.lastName ?? undefined} size="sm" />)}
          {group._count.members > FACES ? <em>+{group._count.members - FACES}</em> : null}
        </div>
        <div className="og-actions">
          <Button onClick={onMembers} size="sm" type="button" variant="secondary">{t('admin.groups.members', 'Members')}</Button>
          <Button onClick={onEdit} size="sm" type="button" variant="secondary">{t('org.groups.edit')}</Button>
          {group.isDynamic ? <Button onClick={onSync} size="sm" type="button" variant="secondary">{t('admin.groupRule.recalculate', 'Recalculate')}</Button> : null}
          <button aria-label={t('org.groups.remove', { name: group.name })} className="ds-button ds-button--secondary ds-button--sm" onClick={onArchive} type="button"><LineIcon name="trash" size={15} /></button>
        </div>
      </div>
    </section>
  );
}

/** «Группы»: learning teams as cards, filled by hand or by a rule. */
export function GroupsTab({ onChanged }: { onChanged: () => void }) {
  const { t } = useTranslation();
  const { act } = useOrg();
  const { state, refresh } = useAsyncData(loadGroups, [], { unauthenticated: t('admin.groups.sessionExpired', 'Your session expired. Sign in again.'), error: t('admin.groups.loadError', 'Unable to load groups.') });
  const reload = async () => { await refresh(); onChanged(); };
  const windows = useGroupWindows(reload);
  const [membersGroup, setMembersGroup] = useState<Group | null>(null);
  const [removing, setRemoving] = useState<Group | null>(null);

  const loaded = state.status === 'loaded' ? state.data : null;
  const groups = loaded?.groups.filter((group) => group.status === 'active') ?? [];
  const archived = loaded?.groups.filter((group) => group.status !== 'active') ?? [];
  const card = (group: Group) => (
    <GroupCard
      data={loaded!}
      group={group}
      key={group.id}
      onArchive={() => setRemoving(group)}
      onEdit={() => windows.open(group)}
      onMembers={() => setMembersGroup(group)}
      onSync={() => { void act(() => syncDynamicGroup(group.id), t('org.groups.synced')).then(() => reload()); }}
    />
  );

  return (
    <div className="og-stack">
      {state.status === 'loaded' ? null : <p className="og-empty" role={state.status === 'loading' ? 'status' : 'alert'}>{state.status === 'loading' ? t('admin.groups.loading', 'Loading groups...') : state.message}</p>}
      <div className="og-cards">
        {groups.map(card)}
        <button className="og-add hd-card" onClick={() => windows.open('new')} type="button">
          <LineIcon name="plus" size={22} />
          <b>{t('org.groups.add')}</b>
          <small>{t('org.groups.addHint')}</small>
        </button>
      </div>
      {archived.length ? (
        <details className="og-more">
          <summary>{t('org.groups.archived', { count: archived.length })}</summary>
          <div className="og-cards">{archived.map(card)}</div>
        </details>
      ) : null}
      {windows.dialog}
      <GroupMembersDialog group={membersGroup} onChanged={reload} onClose={() => setMembersGroup(null)} />
      <ConfirmDialog
        cancelLabel={t('common.cancel', 'Cancel')}
        confirmLabel={t('org.groups.removeConfirm')}
        message={t('org.groups.removeText', { name: removing?.name ?? '', count: removing?._count.members ?? 0 })}
        onCancel={() => setRemoving(null)}
        onConfirm={() => {
          const group = removing;
          setRemoving(null);
          if (group) void act(() => apiRequest(`/groups/${group.id}`, { method: 'DELETE' }), t('org.groups.removed')).then(() => reload());
        }}
        open={removing !== null}
        title={t('org.groups.removeTitle')}
      />
    </div>
  );
}
