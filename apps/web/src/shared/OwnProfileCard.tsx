import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { FileButton } from '../features/appearance/FileButton.js';
import { supportedLocales } from '../i18n/index.js';
import { ApiClientError, apiDownloadRequest, apiRequest } from './apiClient.js';
import { getOwnProfile, removeOwnPhoto, updateCurrentUserPreferences, updateOwnProfile, uploadOwnPhoto, type OwnProfile } from './api/auth.js';
import type { CurrentUser } from './api/types.js';
import { LineIcon } from './lineIcons.js';
import { useSession } from './session.js';
import { AVATAR_GRADIENTS } from './ui.js';
import { CustomFieldInputs } from '../features/user-fields/CustomFieldInputs.js';
import { customFieldsPayload, missingRequired, languageOf, toFormValues, type FormValues } from '../features/user-fields/model.js';
import { useUserFieldViews } from '../features/user-fields/useUserFieldViews.js';

const PHOTO_TYPES = ['image/jpeg', 'image/png', 'image/webp'];
const PHOTO_MAX_BYTES = 1_048_576;
const ABOUT_MAX = 500;
const PHONE_PATTERN = /^\+?[0-9][0-9 ()-]{3,23}[0-9]$/;
/**
 * Refreshing the session shows the page's loading state for a moment and remounts this card, so the "saved" notice
 * would be lost; it is carried over the remount here.
 */
let savedNoticePending = false;
const FALLBACK_ZONES = ['Asia/Almaty', 'Asia/Qyzylorda', 'Asia/Aqtobe', 'Asia/Oral', 'Europe/Moscow', 'Asia/Shanghai', 'UTC'];

function timeZones(current: string): string[] {
  const supported = typeof Intl.supportedValuesOf === 'function' ? Intl.supportedValuesOf('timeZone') : FALLBACK_ZONES;
  return supported.includes(current) ? supported : [current, ...supported];
}

const LOCALE_NAMES = { ru: 'Русский', en: 'English', kk: 'Қазақша', zh: '中文' } as const;
type Identity = { lastName: string; firstName: string; email: string; position: string };
const identityOf = (user: CurrentUser | null | undefined): Identity => ({ lastName: user?.lastName ?? '', firstName: user?.firstName ?? '', email: user?.email ?? '', position: user?.position ?? '' });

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
function IdentityFields({ value, editable, onChange, afterEmail }: { value: Identity; editable: boolean; onChange: (value: Identity) => void; afterEmail: ReactNode }) {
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

function PhoneField({ value, invalid, onChange }: { value: string; invalid: boolean; onChange: (value: string) => void }) {
  const { t } = useTranslation();
  return (
    <>
      <label htmlFor="own-profile-phone">{t('security.profilePhone')}</label>
      <input aria-describedby={invalid ? 'own-profile-phone-error' : undefined} aria-invalid={invalid} autoComplete="tel" id="own-profile-phone" maxLength={25} onChange={(event) => onChange(event.target.value)} type="tel" value={value} />
      {invalid ? <p className="admin-form__error" id="own-profile-phone-error" role="alert">{t('security.profilePhoneInvalid')}</p> : null}
    </>
  );
}

/**
 * PR 496, stage 28.10: the person's own data: names, e-mail and position (an administrator edits their own), phone, time zone,
 * language of the interface, colour of the avatar, photo, a short note and the organization's own fields. One «Save» for all.
 */
export function OwnProfileCard({ className = 'learner-profile__card' }: { className?: string }) {
  const { t, i18n } = useTranslation();
  const session = useSession();
  const user = session.currentUser ?? null;
  const editable = Boolean(user?.roles.includes('admin')) && !user?.viewAs;
  const [identity, setIdentity] = useState<Identity>(() => identityOf(user));
  const [locale, setLocale] = useState(user?.locale ?? 'ru');
  const [tone, setTone] = useState<number | null>(user?.avatarColor ?? null);
  const userFields = useUserFieldViews('own');
  const [customValues, setCustomValues] = useState<FormValues>({});
  const [profile, setProfile] = useState<OwnProfile | null>(null);
  const [phone, setPhone] = useState('');
  const [timezone, setTimezone] = useState('');
  const [aboutMe, setAboutMe] = useState('');
  const [photoUrl, setPhotoUrl] = useState<string | null>(null);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(() => {
    const pending = savedNoticePending;
    savedNoticePending = false;
    return pending ? { kind: 'ok', text: t('security.profileSaved') } : null;
  });
  const [fieldError, setFieldError] = useState<'phone' | null>(null);
  const [busy, setBusy] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);

  const apply = useCallback((next: OwnProfile) => {
    setProfile(next);
    setPhone(next.phone ?? '');
    setTimezone(next.timezone);
    setAboutMe(next.aboutMe ?? '');
    setCustomValues(toFormValues(next.customFields));
  }, []);

  const load = useCallback(() => {
    getOwnProfile().then((next) => { apply(next); setLoadFailed(false); }).catch(() => setLoadFailed(true));
  }, [apply]);
  useEffect(load, [load]);

  // The picture is private: it is fetched with the session and shown from a local object URL.
  const photoVersion = profile?.hasPhoto ? profile.version : null;
  useEffect(() => {
    if (photoVersion === null) { setPhotoUrl(null); return undefined; }
    let url: string | null = null;
    let active = true;
    apiDownloadRequest('/users/me/photo?size=thumb').then(({ blob }) => {
      if (!active) return;
      url = URL.createObjectURL(blob);
      setPhotoUrl(url);
    }).catch(() => { if (active) setPhotoUrl(null); });
    return () => { active = false; if (url) URL.revokeObjectURL(url); };
  }, [photoVersion]);

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!profile) return;
    const trimmedPhone = phone.trim();
    if (trimmedPhone && !PHONE_PATTERN.test(trimmedPhone)) { setFieldError('phone'); setMessage(null); return; }
    const renamed = editable && JSON.stringify(identity) !== JSON.stringify(identityOf(user));
    if (renamed && (!identity.firstName.trim() || !identity.lastName.trim() || !identity.email.trim())) { setMessage({ kind: 'error', text: t('profilePage.namesRequired') }); return; }
    const missing = missingRequired(userFields.fields, customValues, languageOf(i18n.language));
    if (missing.length > 0) { setFieldError(null); setMessage({ kind: 'error', text: t('userFields.requiredMissing', { fields: missing.join(', ') }) }); return; }
    setFieldError(null);
    setBusy(true);
    try {
      if (renamed && user) {
        // The update of a person takes the whole card, so what is not edited here is sent back as it is.
        await apiRequest(`/users/${user.id}`, { method: 'PATCH', body: JSON.stringify({
          email: identity.email.trim(), firstName: identity.firstName.trim(), lastName: identity.lastName.trim(), status: 'active', locale: user.locale, timezone,
          ...(user.middleName ? { middleName: user.middleName } : {}), ...(user.shift ? { shift: user.shift } : {}),
          ...(identity.position.trim() && identity.position !== (user.position ?? '') ? { position: identity.position.trim() } : {}),
        }) });
      }
      const customFields = customFieldsPayload(userFields.fields, customValues, toFormValues(profile.customFields));
      const newLocale = user && locale !== user.locale ? locale : undefined;
      const next = await updateOwnProfile({ version: profile.version, phone: trimmedPhone || null, timezone, aboutMe: aboutMe.trim() || null, ...(customFields ? { customFields } : {}) });
      if (newLocale || (tone !== null && tone !== (user?.avatarColor ?? null))) {
        await updateCurrentUserPreferences({ ...(newLocale ? { locale: newLocale } : {}), ...(tone !== null ? { avatarColor: tone } : {}) });
        if (newLocale) await i18n.changeLanguage(newLocale);
      }
      const sessionChanged = renamed || Boolean(newLocale) || (tone !== null && tone !== (user?.avatarColor ?? null)) || next.phone !== profile.phone || next.timezone !== profile.timezone;
      apply(next);
      setMessage({ kind: 'ok', text: t('security.profileSaved') });
      if (sessionChanged) {
        savedNoticePending = true;
        await session.refreshUser();
      }
    } catch (error) {
      if (error instanceof ApiClientError && error.status === 409) {
        load();
        setMessage({ kind: 'error', text: t(renamed ? 'profilePage.emailTaken' : 'security.profileConflict') });
      } else {
        setMessage({ kind: 'error', text: t('security.profileSaveError') });
      }
    } finally {
      setBusy(false);
    }
  }

  async function choosePhoto(file: File) {
    if (!PHOTO_TYPES.includes(file.type)) { setMessage({ kind: 'error', text: t('security.photoBadType') }); return; }
    if (file.size > PHOTO_MAX_BYTES) { setMessage({ kind: 'error', text: t('security.photoTooBig') }); return; }
    await changePhoto(() => uploadOwnPhoto(file));
  }

  async function changePhoto(action: () => Promise<OwnProfile>) {
    setBusy(true);
    try {
      setProfile(await action());
      setMessage(null);
    } catch {
      setMessage({ kind: 'error', text: t('security.photoError') });
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className={className} aria-labelledby="own-profile-title">
      <h2 id="own-profile-title">{t('profilePage.tab.me')}</h2>
      {loadFailed ? <p className="admin-form__error" role="alert">{t('security.profileLoadError')}</p> : null}
      {profile ? (
        <form className="pf-form" noValidate onSubmit={(event) => void save(event)}>
          <div className="pf-grid">
            <IdentityFields afterEmail={<div className="pf-field"><PhoneField invalid={fieldError === 'phone'} onChange={(next) => { setPhone(next); setFieldError(null); }} value={phone} /></div>} editable={editable} onChange={setIdentity} value={identity} />
            <div className="pf-field">
              <label htmlFor="own-profile-timezone">{t('security.profileTimezone')}</label>
              <select id="own-profile-timezone" onChange={(event) => setTimezone(event.target.value)} value={timezone}>
                {timeZones(profile.timezone).map((zone) => <option key={zone} value={zone}>{zoneLabel(zone)}</option>)}
              </select>
            </div>
          </div>
          {editable ? null : <p className="rp-muted">{t('security.profileReadonly')}</p>}
          <div aria-label={t('profile.language')} className="pf-field" role="group">
            <span>{t('profile.language')}</span>
            <div className="as-seg pf-seg">
              {supportedLocales.map((code) => <button aria-pressed={locale === code} className={locale === code ? 'as-seg__on' : undefined} key={code} onClick={() => setLocale(code)} type="button" value={code}>{LOCALE_NAMES[code]}</button>)}
            </div>
          </div>
          <div aria-label={t('profilePage.avatarColor')} className="pf-field" role="group">
            <span>{t('profilePage.avatarColor')}</span>
            <div className="pf-tones">
              {AVATAR_GRADIENTS.map((gradient, index) => <button aria-label={t('profilePage.colorN', { n: index + 1 })} aria-pressed={tone === index} className="pf-tone" key={gradient} onClick={() => setTone(index)} style={{ background: gradient }} type="button" />)}
            </div>
          </div>
          <div className="pf-photo">
            {photoUrl
              ? <img alt={t('security.photoAlt')} height={72} src={photoUrl} width={72} />
              : <span aria-hidden="true" className="pf-photo__none"><LineIcon name="camera" size={22} /></span>}
            <div>
              <FileButton accept={PHOTO_TYPES.join(',')} disabled={busy} label={t('security.photoChoose')} onFile={(file) => { void choosePhoto(file); }} />
              <small className="rp-muted">{t('security.photoHint')}</small>
              {profile.hasPhoto ? <button className="admin-btn admin-btn--secondary" disabled={busy} onClick={() => void changePhoto(removeOwnPhoto)} type="button">{t('security.photoRemove')}</button> : null}
            </div>
          </div>
          <div className="pf-field">
            <label htmlFor="own-profile-about">{t('security.profileAbout')}</label>
            <textarea id="own-profile-about" maxLength={ABOUT_MAX} onChange={(event) => setAboutMe(event.target.value)} rows={3} value={aboutMe} />
            <small className="rp-muted">{t('security.profileAboutCounter', { count: aboutMe.length, max: ABOUT_MAX })}</small>
          </div>
          {userFields.fields.length > 0 ? <fieldset className="pf-custom"><legend>{t('userFields.profileSection')}</legend><CustomFieldInputs fields={userFields.fields} values={customValues} idPrefix="own-field" onChange={(key, value) => setCustomValues((current) => ({ ...current, [key]: value }))} /></fieldset> : null}
          <div className="admin-form__actions">
            <button className="admin-btn admin-btn--primary" disabled={busy} type="submit"><LineIcon name="save" size={16} /> {busy ? t('security.profileSaving') : t('security.profileSave')}</button>
            {message ? <span role={message.kind === 'error' ? 'alert' : 'status'}>{message.text}</span> : null}
          </div>
        </form>
      ) : loadFailed ? null : <p role="status">{t('security.loading')}</p>}
    </section>
  );
}
