import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { Dialog } from '../../shared/ui.js';
import { ChatPanel } from './ChatPanel.js';

/** Stage 27.20: the window «Помощник» opened by the robot button of the top bar. */
export function AskHelperDialog({ open, onClose, name }: { open: boolean; onClose: () => void; name: string }) {
  const { t } = useTranslation();
  const titleId = useId();
  return (
    <Dialog className="hp-dialog" labelledBy={titleId} onClose={onClose} open={open}>
      <div className="hp-dialog__head">
        <h2 id={titleId}>{name || t('askHelper.title')}</h2>
        <button aria-label={t('askHelper.close')} className="admin-btn admin-btn--secondary" onClick={onClose} type="button">✕</button>
      </div>
      {open ? <ChatPanel intro={t('askHelper.intro')} name={name || t('askHelper.title')} suggestions={[0, 1, 2, 3].map((index) => t(`askHelper.suggestion.${index}`))} /> : null}
      <div className="ds-dialog__actions">
        <button className="admin-btn admin-btn--secondary" onClick={onClose} type="button">{t('askHelper.close')}</button>
      </div>
    </Dialog>
  );
}
