import { useId, useRef, type ChangeEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { LineIcon } from '../../shared/lineIcons.js';

/**
 * PR 617: a file chooser with translated texts. The native control shows "Choose file / No file chosen" in the language of the browser,
 * not of the platform, so the real input stays hidden and a button of the admin design opens it.
 */
export function FileButton({ accept, compact, disabled, label, fileName, onFile }: { accept: string; compact?: boolean; disabled?: boolean; label: string; fileName?: string | null; onFile: (file: File) => void }) {
  const { t } = useTranslation();
  const input = useRef<HTMLInputElement | null>(null);
  const statusId = useId();

  function change(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (file) onFile(file);
  }

  return (
    <span className="file-button">
      <input ref={input} accept={accept} aria-describedby={statusId} aria-label={label} className="file-button__input" data-testid="file-button-input" disabled={disabled} onChange={change} tabIndex={-1} type="file" />
      {compact ? <button aria-label={label} className="lk-pick" disabled={disabled} id={statusId} onClick={() => input.current?.click()} title={label} type="button"><LineIcon name="upload" size={20} /></button> : (
        <>
          <button className="admin-btn admin-btn--secondary" disabled={disabled} onClick={() => input.current?.click()} type="button">{label}</button>
          <span className="file-button__name" id={statusId}>{fileName || t('startPages.appearance.noFile')}</span>
        </>
      )}
    </span>
  );
}
