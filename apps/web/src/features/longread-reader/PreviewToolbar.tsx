import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { PREVIEW_DEVICES, PREVIEW_THEMES, type PreviewDevice, type PreviewTheme } from './previewPrefs.js';

const icon = (children: ReactNode) => <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" focusable="false">{children}</svg>;
const DEVICE_ICONS: Record<PreviewDevice, ReactNode> = {
  desktop: icon(<><rect x="3" y="4" width="18" height="12" rx="2" /><path d="M8 20h8M12 16v4" /></>),
  tablet: icon(<><rect x="5" y="3" width="14" height="18" rx="2" /><path d="M11 18h2" /></>),
  phone: icon(<><rect x="7" y="2.5" width="10" height="19" rx="2" /><path d="M11 18.5h2" /></>),
};
const THEME_ICONS: Record<PreviewTheme, ReactNode> = {
  light: icon(<><circle cx="12" cy="12" r="4" /><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" /></>),
  dark: icon(<path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z" />),
};

type Props = {
  device: PreviewDevice; theme: PreviewTheme; onDevice: (device: PreviewDevice) => void; onTheme: (theme: PreviewTheme) => void;
  /** The address a colleague with edit rights opens to see the same chapter; null while it cannot be built. */
  address: string | null;
};

/** PR 587: icon switches for the device and the preview theme, and "copy the preview address". */
export function PreviewToolbar({ device, theme, onDevice, onTheme, address }: Props) {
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
          <button key={item} type="button" className="lr-preview-icon" aria-pressed={device === item} aria-label={t(`longreadReader.${item}`)} title={t(`longreadReader.${item}`)} onClick={() => onDevice(item)}>{DEVICE_ICONS[item]}</button>
        ))}
      </div>
      <div className="lr-preview-switch" role="group" aria-label={t('longreadReader.previewTheme')}>
        {PREVIEW_THEMES.map((item) => (
          <button key={item} type="button" className="lr-preview-icon" aria-pressed={theme === item} aria-label={t(`longreadReader.theme_${item}`)} title={t(`longreadReader.theme_${item}`)} onClick={() => onTheme(item)}>{THEME_ICONS[item]}</button>
        ))}
      </div>
      {address ? <button type="button" className="admin-btn admin-btn--secondary lr-preview-copy" onClick={() => void copy()}>{t('longreadReader.copyAddress')}</button> : null}
      <span className="ui-visually-hidden" role="status">{copied === 'done' ? t('longreadReader.addressCopied') : copied === 'failed' ? t('longreadReader.addressNotCopied') : ''}</span>
      {copied === 'failed' && address ? <input className="lr-preview-address" readOnly value={address} aria-label={t('longreadReader.previewAddress')} onFocus={(event) => event.currentTarget.select()} /> : null}
    </>
  );
}
