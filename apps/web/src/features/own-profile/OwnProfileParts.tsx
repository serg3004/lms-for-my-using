import { useEffect, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { FileButton } from '../../shared/FileButton.js';
import { supportedLocales } from '../../i18n/index.js';
import { apiDownloadRequest } from '../../shared/apiClient.js';
import type { OwnProfile } from '../../shared/api/auth.js';
import { LineIcon } from '../../shared/lineIcons.js';
import type { Identity } from './ownProfileSave.js';
import { AVATAR_GRADIENTS } from '../../shared/ui.js';

export const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const ABOUT_MAX = 500;
const FALLBACK_ZONES = ['Asia/Almaty', 'Asia/Qyzylorda', 'Asia/Aqtobe', 'Asia/Oral', 'Europe/Moscow', 'Asia/Shanghai', 'UTC'];
const LOCALE_NAMES = { ru: 'Русский', en: 'English', kk: 'Қазақша', zh: '中文' } as const;

function timeZones(current: string): string[] {
  const supported = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : FALLBACK_ZONES;
  return supported.includes(current) ? supported : [current, ...supported];
}

/** «Asia/Almaty (UTC+5)»: the zone with its offset today. */
function zoneLabel(zone: string): string {
  try {
    const offset = new Intl.DateTimeFormat('en', { timeZone: zone, timeZoneName: 'shortOffset' }).formatToParts(new Date()).find((part) => part.type === 'timeZoneName')?.value;
    return offset ? `${zone} (${offset.replace('GMT', 'UTC')})` : zone;
  } catch {
    return zone;
  }
}

/** The names, e-mail and position. An administrator changes their own here; everybody else only reads them. */
export function IdentityFields({ value, editable, onChange, afterEmail }: { value: Identity; editable: boolean; onChange: (value: Identity) => void; afterEmail: ReactNode }) {
  const { t } = useTranslation();
  const field = (key: keyof Identity, label: string, type = 'text') => (
    <div className="pf-field">
      <label htmlFor={`own-profile-${key}`}>{label}</label>
      <input id={`own-profile-${key}`} maxLength={key === 'email' ? 320 : 120} onChange={(event) => onChange({ ...value, [key]: event.target.value })} readOnly={!editable} type={type} value={value[key]} />
    </div>
  );
  return (
    <>
      {field('lastName', t('profilePage.lastName'))}
      {field('firstName', t('profilePage.firstName'))}
      {field('email', t('profile.email'), 'email')}
      {afterEmail}
      {field('position', t('profile.position'))}
    </>
  );
}

export function PhoneField({ value, invalid, onChange }: { value: string; invalid: boolean; onChange: (value: string) => void }) {
  const { t } = useTranslation();
  return (
    <>
      <label htmlFor="own-profile-phone">{t('security.profilePhone')}</label>
      <input aria-describedby={invalid ? 'own-profile-phone-error' : undefined} aria-invalid={invalid} autoComplete="tel" id="own-profile-phone" maxLength={25} onChange={(event) => onChange(event.target.value)} type="tel" value={value} />
      {invalid ? <p className="admin-form__error" id="own-profile-phone-error" role="alert">{t('security.profilePhoneInvalid')}</p> : null}
    </>
  );
}

/** The list holds the saved zone even when the browser does not know it. */
export function TimeZoneField({ saved, value, onChange }: { saved: string; value: string; onChange: (value: string) => void }) {
  const { t } = useTranslation();
  return (
    <div className="pf-field">
      <label htmlFor="own-profile-timezone">{t('security.profileTimezone')}</label>
      <select id="own-profile-timezone" onChange={(event) => onChange(event.target.value)} value={value}>
        {timeZones(saved).map((zone) => <option key={zone} value={zone}>{zoneLabel(zone)}</option>)}
      </select>
    </div>
  );
}

type ChoiceProps = { locale: string; tone: number | null; onLocale: (locale: string) => void; onTone: (tone: number) => void };

export function LanguageAndColour({ locale, tone, onLocale, onTone }: ChoiceProps) {
  const { t } = useTranslation();
  return (
    <>
      <div aria-label={t('profile.language')} className="pf-field" role="group">
        <span>{t('profile.language')}</span>
        <div className="as-seg pf-seg">
          {supportedLocales.map((code) => <button aria-pressed={locale === code} className={locale === code ? 'as-seg__on' : undefined} key={code} onClick={() => onLocale(code)} type="button" value={code}>{LOCALE_NAMES[code]}</button>)}
        </div>
      </div>
      <div aria-label={t('profilePage.avatarColor')} className="pf-field" role="group">
        <span>{t('profilePage.avatarColor')}</span>
        <div className="pf-tones">
          {AVATAR_GRADIENTS.map((gradient, index) => <button aria-label={t('profilePage.colorN', { n: index + 1 })} aria-pressed={tone === index} className="pf-tone" key={gradient} onClick={() => onTone(index)} style={{ background: gradient }} type="button" />)}
        </div>
      </div>
    </>
  );
}

/** The picture is private: it is fetched with the session and shown from a local object URL. */
function usePhotoUrl(version: number | null) {
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  useEffect(() => {
    if (version === null) { setPhotoUrl(null); return undefined; }
    let url: string | null = null;
    let active = true;
    apiDownloadRequest('/users/me/photo?size=thumb').then(({ blob }) => {
      if (!active) return;
      url = URL.createObjectURL(blob);
      setPhotoUrl(url);
    }).catch(() => { if (active) setPhotoUrl(null); });
    return () => { active = false; if (url) URL.revokeObjectURL(url); };
  }, [version]);
  return photoUrl;
}

type PhotoProps = { profile: OwnProfile; busy: boolean; onFile: (file: File) => void; onRemove: () => void };

export function PhotoRow({ profile, busy, onFile, onRemove }: PhotoProps) {
  const { t } = useTranslation();
  const photoUrl = usePhotoUrl(profile.hasPhoto ? profile.version : null);
  return (
    <div className="pf-photo">
      {photoUrl
        ? <img alt={t('security.photoAlt')} height={72} src={photoUrl} width={72} />
        : <span aria-hidden="true" className="pf-photo__none"><LineIcon name="camera" size={22} /></span>}
      <div>
        <FileButton accept={PHOTO_TYPES.join(',')} disabled={busy} label={t('security.photoChoose')} onFile={onFile} />
        <small className="rp-muted">{t('security.photoHint')}</small>
        {profile.hasPhoto ? <button className="admin-btn admin-btn--secondary" disabled={busy} onClick={onRemove} type="button">{t('security.photoRemove')}</button> : null}
      </div>
    </div>
  );
}

export function AboutField({ value, onChange }: { value: string; onChange: (value: string) => void }) {
  const { t } = useTranslation();
  return (
    <div className="pf-field">
      <label htmlFor="own-profile-about">{t('security.profileAbout')}</label>
      <textarea id="own-profile-about" maxLength={ABOUT_MAX} onChange={(event) => onChange(event.target.value)} rows={3} value={value} />
      <small className="rp-muted">{t('security.profileAboutCounter', { count: value.length, max: ABOUT_MAX })}</small>
    </div>
  );
}
