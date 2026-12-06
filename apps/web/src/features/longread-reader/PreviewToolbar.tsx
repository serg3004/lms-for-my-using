import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { PREVIEW_DEVICES, PREVIEW_THEMES, type PreviewDevice, type PreviewTheme } from './previewPrefs.js';

type Props = {
  device: PreviewDevice; theme: PreviewTheme; onDevice: (device: PreviewDevice) => void; onTheme: (theme: PreviewTheme) => void;
  /** The address a colleague with edit rights opens to see the same chapter; null while it cannot be built. */
  address: string | null;
  /** «Check the conditions»: the preview shows what a reader who has just started sees. */
  check?: boolean; onCheck?: (value: boolean) => void;
};

/** PR 587/640: switches for the device and the preview theme (with words, as in the mockup), and "copy the preview address". */
export function PreviewToolbar({ device, theme, onDevice, onTheme, address, check = false, onCheck }: Props) {
  const { t } = useTranslation();
  const [copied, setCopied] = useState<'idle' | 'done' | 'failed'>('idle');

  async function copy() {
    if (!address) return;
    try { await navigator.clipboard.writeText(address); setCopied('done'); } catch { setCopied('failed'); }
  }

  return (
    <>
      <div className="lr-preview-switch" role="group" aria-label={t('longreadReader.previewDevices')}>
        {PREVIEW_DEVICES.map((item) => (
          <button key={item} type="button" className="lr-preview-icon" aria-pressed={device === item} onClick={() => onDevice(item)}>{t(`longreadReader.${item}`)}</button>
        ))}
      </div>
      <div className="lr-preview-switch" role="group" aria-label={t('longreadReader.previewTheme')}>
        {PREVIEW_THEMES.map((item) => (
          <button key={item} type="button" className="lr-preview-icon" aria-pressed={theme === item} onClick={() => onTheme(item)}>{t(`longreadReader.theme_${item}`)}</button>
        ))}
      </div>
      {onCheck && <label className="lr-preview-check"><input type="checkbox" checked={check} onChange={(event) => onCheck(event.target.checked)} />{t('longreadReader.checkConditions')}</label>}
      {address ? <button type="button" className="admin-btn admin-btn--secondary lr-preview-copy" onClick={() => void copy()}>{t('longreadReader.copyAddress')}</button> : null}
      <span className="ui-visually-hidden" role="status">{copied === 'done' ? t('longreadReader.addressCopied') : copied === 'failed' ? t('longreadReader.addressNotCopied') : ''}</span>
      {copied === 'failed' && address ? <input className="lr-preview-address" readOnly value={address} aria-label={t('longreadReader.previewAddress')} onFocus={(event) => event.currentTarget.select()} /> : null}
    </>
  );
}
