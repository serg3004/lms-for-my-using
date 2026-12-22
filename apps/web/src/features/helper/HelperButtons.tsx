import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { AskHelperDialog } from './AskHelperDialog.js';
import { HelperSettingsDialog } from './HelperSettingsDialog.js';
import { useHelper } from './helperPrefs.js';

const ICONS = {
  gear: <><circle cx="12" cy="12" r="3" /><path d="M12 2v3M12 19v3M4.2 4.2l2.1 2.1M17.7 17.7l2.1 2.1M2 12h3M19 12h3M4.2 19.8l2.1-2.1M17.7 6.3l2.1-2.1" /></>,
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
