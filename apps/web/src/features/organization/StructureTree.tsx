import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { LineIcon } from '../../shared/lineIcons.js';
import { departmentStats } from './model.js';
import { useOrg } from './orgContext.js';

/** The tree of departments with the number of people of each branch. */
export function StructureTree() {
  const { t } = useTranslation();
  const { index, selectedId, select } = useOrg();
  const [closed, setClosed] = useState<Set<string>>(new Set());

  const toggle = (id: string) => setClosed((current) => {
    const next = new Set(current);
    if (!next.delete(id)) next.add(id);
    return next;
  });

  const rows = (parent: string | null, level: number) => index.children(parent).map((department) => {
    const nested = index.children(department.id).length > 0;
    const open = !closed.has(department.id);
    return (
      <li aria-expanded={nested ? open : undefined} key={department.id}>
        <button
          aria-current={selectedId === department.id}
          className="og-row"
          onClick={() => { if (selectedId === department.id && nested) toggle(department.id); select(department.id); }}
          style={{ paddingLeft: 12 + level * 22 }}
          type="button"
        >
          {nested ? <LineIcon name={open ? 'chevronDown' : 'chevronRight'} size={16} /> : <i />}
          <span>{department.name}</span>
          <em>{departmentStats(index, department.id).people}</em>
        </button>
        {nested && open ? <ul className="og-tree" style={{ padding: 0 }}>{rows(department.id, level + 1)}</ul> : null}
      </li>
    );
  });

  return <ul aria-label={t('org.tree.label')} className="og-tree">{rows(null, 0)}</ul>;
}
