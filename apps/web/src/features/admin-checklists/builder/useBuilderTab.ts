import { useCallback, useEffect, useState } from 'react';
import { builderTabFromHash, type BuilderTab } from '../ChecklistBuilderTabs.js';

/** PR 435: the open tab is kept in the address (`#settings`); both tabs stay mounted, so nothing unsaved is lost when switching. */
export function useBuilderTab() {
  const [tab, setTab] = useState<BuilderTab>(() => builderTabFromHash(typeof window === 'undefined' ? '' : window.location.hash));
  const changeTab = useCallback((next: BuilderTab) => {
    setTab(next);
    try { window.history.replaceState(window.history.state, '', `${window.location.pathname}${window.location.search}${next === 'settings' ? '#settings' : ''}`); } catch { /* the address stays as it was */ }
  }, []);
  useEffect(() => {
    const onHash = () => setTab(builderTabFromHash(window.location.hash));
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  return { tab, changeTab };
}
