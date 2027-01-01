import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AskHelperDialog } from './AskHelperDialog.js';
import { HelperSettingsDialog } from './HelperSettingsDialog.js';
import { useHelper } from './helperPrefs.js';

const ICONS = {
  gear: <path d="M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1z" />,
  bot: <><rect x="4" y="8" width="16" height="11" rx="3" /><path d="M12 4v4M9 13h.01M15 13h.01M9 16.5h6" /></>,
};

/** Stage 27.20: the two buttons of the top bar: «ask the helper» and «helper, effects and sound». */
export function HelperButtons({ className = 'shell-btn shell-btn--square' }: { className?: string }) {
  const { t } = useTranslation();
  const helper = useHelper();
  const [open, setOpen] = useState<'ask' | 'settings' | null>(null);
  const icon = (name: keyof typeof ICONS) => <svg aria-hidden="true" fill="none" height="20" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="1.8" viewBox="0 0 24 24" width="20">{ICONS[name]}</svg>;
  return (
    <>
      <button aria-label={t('helper.askOpen')} className={className} onClick={() => setOpen('ask')} title={t('helper.askOpen')} type="button">{icon('bot')}</button>
      <button aria-label={t('helper.open')} className={className} onClick={() => setOpen('settings')} title={t('helper.open')} type="button">{icon('gear')}</button>
      {open === 'ask' ? <AskHelperDialog name={t(`helper.mascot.${helper.mascot}.0`)} onClose={() => setOpen(null)} open /> : null}
      {open === 'settings' ? <HelperSettingsDialog onClose={() => setOpen(null)} open /> : null}
    </>
  );
}
