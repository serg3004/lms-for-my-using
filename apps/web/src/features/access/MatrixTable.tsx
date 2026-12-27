import { RIGHT_GROUPS, RIGHT_KEYS, type RightKey } from '@lms/shared/role-rights';
import type { TFunction } from 'i18next';
import { Fragment } from 'react';
import { useTranslation } from 'react-i18next';

import type { RoleColumn } from '../../shared/api/roleRights.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { editable, withRights, type Draft } from './matrix.js';
import { roleColor, roleName } from './model.js';

type Group = { key: string; name: string; all: readonly RightKey[]; shown: readonly RightKey[] };
type Cells = { roles: RoleColumn[]; draft: Draft; highlight: string; onDraft: (next: Draft) => void };

/** The groups that have a right matching the search; a group keeps all its rights for «выбрать все». */
function shownGroups(t: TFunction, query: string): Group[] {
  const wanted = query.trim().toLowerCase();
  return RIGHT_GROUPS.map((group) => {
    const name = t(`access.group.${group.key}`);
    const all = group.rights as readonly RightKey[];
    const shown = all.filter((right) => !wanted || `${name} ${t(`access.right.${right}`)}`.toLowerCase().includes(wanted));
    return { key: group.key, name, all, shown };
  }).filter((group) => group.shown.length > 0);
}

const columnClass = (role: RoleColumn, highlight: string) => (role.key === highlight ? 'ac-hl' : undefined);

function GroupToggle({ role, group, rights, ticks, onToggle }: { role: RoleColumn; group: string; rights: readonly RightKey[]; ticks: ReadonlySet<RightKey> | undefined; onToggle: (on: boolean) => void }) {
  const { t } = useTranslation();
  const on = rights.filter((right) => ticks?.has(right)).length;
  const state = on === rights.length ? 'all' : on > 0 ? 'some' : 'none';
  const changeable = rights.filter((right) => editable(role, right));
  return (
    <button
      aria-label={t('access.matrix.groupToggle', { group, role: roleName(t, role) })}
      aria-pressed={state === 'all' ? true : state === 'some' ? 'mixed' : false}
      className={`ac-gtg ac-gtg--${state}`}
      disabled={changeable.length === 0}
      onClick={() => onToggle(!changeable.every((right) => ticks?.has(right)))}
      type="button"
    >
      {state === 'all' ? <LineIcon name="check" size={14} /> : state === 'some' ? '–' : null}
    </button>
  );
}

function RightRow({ right, roles, draft, highlight, onDraft }: Cells & { right: RightKey }) {
  const { t } = useTranslation();
  const name = t(`access.right.${right}`);
  const tip = t(`access.tip.${right}`);
  return (
    <tr>
      <th scope="row"><span title={tip}>{name}</span> <button aria-label={tip} className="ac-hint" title={tip} type="button">?</button></th>
      {roles.map((role) => (
        <td className={columnClass(role, highlight)} key={role.key}>
          <input
            aria-label={t('access.matrix.cell', { right: name, role: roleName(t, role) })}
            checked={draft[role.key]?.has(right) ?? false}
            className="ac-tick"
            disabled={!editable(role, right)}
            onChange={(event) => onDraft(withRights(draft, role, [right], event.target.checked))}
            title={editable(role, right) ? tip : t('access.matrix.locked')}
            type="checkbox"
          />
        </td>
      ))}
    </tr>
  );
}

function GroupRows({ group, ...cells }: Cells & { group: Group }) {
  const { roles, draft, highlight, onDraft } = cells;
  return (
    <Fragment>
      <tr className="ac-group">
        <th scope="rowgroup">{group.name}</th>
        {roles.map((role) => (
          <td className={columnClass(role, highlight)} key={role.key}>
            <GroupToggle group={group.name} onToggle={(on) => onDraft(withRights(draft, role, group.all, on))} rights={group.all} role={role} ticks={draft[role.key]} />
          </td>
        ))}
      </tr>
      {group.shown.map((right) => <RightRow key={right} right={right} {...cells} />)}
    </Fragment>
  );
}

export function MatrixTable({ query, ...cells }: Cells & { query: string }) {
  const { t } = useTranslation();
  const { roles, draft, highlight } = cells;
  const groups = shownGroups(t, query);
  return (
    <div className="hd-card ac-matrix">
      <table>
        <thead>
          <tr>
            <th scope="col">{t('access.matrix.right')}</th>
            {roles.map((role) => (
              <th className={columnClass(role, highlight)} key={role.key} scope="col">
                <span className="ac-role-name"><i style={{ background: roleColor(role) }} />{roleName(t, role)}</span>
                <small>{draft[role.key]?.size ?? 0}/{RIGHT_KEYS.length}</small>
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {groups.length === 0 ? <tr><td colSpan={roles.length + 1}>{t('access.matrix.nothing')}</td></tr> : null}
          {groups.map((group) => <GroupRows group={group} key={group.key} {...cells} />)}
        </tbody>
      </table>
    </div>
  );
}
