import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { LineIcon } from '../../shared/lineIcons.js';
import { departmentStats } from './model.js';
import { useOrg } from './orgContext.js';
import { Button } from '../../shared/ui.js';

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

  // A department chosen elsewhere (search, a link) must be on screen: open the branch it is in.
  useEffect(() => {
    setClosed((current) => {
      const next = new Set(current);
      for (let parent = selectedId ? index.byId.get(selectedId)?.parentId : null; parent; parent = index.byId.get(parent)?.parentId) next.delete(parent);
      return next.size === current.size ? current : next;
    });
    // Only a new choice opens branches: a branch closed by hand stays closed.
  }, [selectedId]); // eslint-disable-line react-hooks/exhaustive-deps

  // «Свернуть всё» is offered once the tree is three levels deep or more.
  const branches = index.departments.filter((department) => department.parentId && index.children(department.id).length > 0);

  const rows = (parent: string | null, level: number) => index.children(parent).map((department) => {
    const nested = index.children(department.id).length > 0;
    const open = !closed.has(department.id);
    return (
      <li aria-expanded={nested ? open : undefined} key={department.id}>
        <button
          aria-current={selectedId === department.id}
          className="og-row"
          onClick={() => { if (selectedId === department.id && nested) toggle(department.id); select(department.id); }}
          style={{ paddingLeft: 12 + level * 18 }}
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

  return (
    <>
      {branches.length > 0 ? (
        <div className="og-actions og-tree-tools">
          <Button onClick={() => setClosed(new Set(branches.map((department) => department.id)))} size="sm" type="button" variant="secondary">{t('org.tree.collapse')}</Button>
          <Button onClick={() => setClosed(new Set())} size="sm" type="button" variant="secondary">{t('org.tree.expand')}</Button>
        </div>
      ) : null}
      <ul aria-label={t('org.tree.label')} className="og-tree">{rows(null, 0)}</ul>
    </>
  );
}
