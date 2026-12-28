import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { listSpaces, switchSpace, type Space } from '../api/accounts.js';
import { isAddressRefused } from '../apiErrorFeedback.js';
import { getOrganization } from '../api/organizations.js';
import { Menu } from '../ui.js';
import { ShellIcon } from './ShellIcon.js';

const BRAND_NAME = 'LearnSpace';

/** The space chip of the top bar: dot, name and a drop-down with the current space, the others, «All spaces» and «New space». */
export function WorkspaceChip({ organizationId }: { organizationId?: string }) {
  const { t } = useTranslation();
  const [info, setInfo] = useState<{ name: string; color: string | null; owner: boolean; others: Space[] } | null>(null);
  useEffect(() => {
    if (!organizationId) return;
    let alive = true;
    void listSpaces().then((list) => {
      const current = list.spaces.find((space) => space.id === organizationId);
      if (alive && current) setInfo({ name: current.name, color: current.color, owner: list.isOwner, others: list.spaces.filter((space) => space.id !== organizationId && !space.archived) });
    }).catch(() => getOrganization(organizationId).then((org) => { if (alive) setInfo({ name: org.name, color: null, owner: false, others: [] }); }).catch(() => { /* the product name stays */ }));
    return () => { alive = false; };
  }, [organizationId]);
  const dot = <span aria-hidden="true" className="shell-workspace__dot" style={info?.color ? { background: info.color } : undefined} />;
  const name = <span className="shell-workspace__name">{info?.name ?? BRAND_NAME}</span>;
  async function enter(space: Space) {
    try {
      await switchSpace(space.id);
      window.location.assign('/admin');
    } catch (error) {
      if (isAddressRefused(error)) window.location.assign('/admin/spaces?refused=address');
      /* otherwise the menu stays; the Spaces page explains the failure */
    }
  }
  return (
    <Menu align="start" ariaLabel={t('spaces.chip.label', { name: info?.name ?? BRAND_NAME })} buttonClassName="shell-workspace" className="shell-workspace-menu" label={<>{dot}{name}<ShellIcon name="chevron" /></>}>
      <button aria-current="true" className="shell-workspace-menu__current" role="menuitem" type="button">{dot}<span>{info?.name ?? BRAND_NAME}</span><span aria-hidden="true">✓</span></button>
      {info?.others.map((space) => <button key={space.id} onClick={() => { void enter(space); }} role="menuitem" type="button"><span aria-hidden="true" className="shell-workspace__dot" style={{ background: space.color }} /><span>{space.name}</span></button>)}
      <a href="/admin/spaces" role="menuitem">{t('spaces.chip.all')}</a>
      {info?.owner ? <a href="/admin/spaces?new=1" role="menuitem">{t('spaces.chip.new')}</a> : null}
    </Menu>
  );
}
