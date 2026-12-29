import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LIBRARY_ICONS, type LibraryIcon } from '@lms/shared/longread-visual';
import { LibraryIconSvg } from './icons.js';

/** The library of icons, opened under the card that asks for one. */
export function IconPicker({ value, onPick }: { value: LibraryIcon; onPick: (icon: LibraryIcon) => void }) {
  const { t } = useTranslation();
  const [open, setOpen] = useState(false);
  const name = (icon: LibraryIcon) => t(`longreadGraphics.icons.${icon}`);
  return <div className="lg-picker">
    <button type="button" className="admin-btn admin-btn--secondary" aria-expanded={open} onClick={() => setOpen(!open)}><LibraryIconSvg name={value} size={20} /> {t('longreadGraphics.icon')}: {name(value)}</button>
    {open && <div role="group" aria-label={t('longreadGraphics.iconLibrary')}>{LIBRARY_ICONS.map((icon) => <button key={icon} type="button" aria-pressed={icon === value} aria-label={name(icon)} title={name(icon)} onClick={() => { onPick(icon); setOpen(false); }}><LibraryIconSvg name={icon} /></button>)}</div>}
  </div>;
}
