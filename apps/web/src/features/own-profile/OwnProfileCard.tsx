import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { ApiClientError } from '../../shared/apiClient.js';
import { getOwnProfile, removeOwnPhoto, uploadOwnPhoto, type OwnProfile } from '../../shared/api/auth.js';
import { draftOf, identityOf, problemOf, storeProfile, type ProfileDraft } from './ownProfileSave.js';
import { AboutField, IdentityFields, LanguageAndColour, PhoneField, PHOTO_TYPES, PhotoRow, TimeZoneField } from './OwnProfileParts.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { useSession } from '../../shared/session.js';
import { CustomFieldInputs } from '../user-fields/CustomFieldInputs.js';
import { toFormValues } from '../user-fields/model.js';
import { useUserFieldViews } from '../user-fields/useUserFieldViews.js';

const PHOTO_MAX_BYTES = 1_048_576;
/**
 * Refreshing the session shows the page's loading state for a moment and remounts this card, so the "saved" notice
 * would be lost; it is carried over the remount here.
 */
let savedNoticePending = false;
type Message = { kind: 'ok' | 'error'; text: string } | null;

/** The line under «Save»; after a save that refreshed the session it starts with «saved». */
function useMessage() {
  const { t } = useTranslation();
  return useState<Message>(() => {
    const pending = savedNoticePending;
    savedNoticePending = false;
    return pending ? { kind: 'ok', text: t('security.profileSaved') } : null;
  });
}

/** The saved profile and what the form holds now. */
function useProfileDraft() {
  const user = useSession().currentUser ?? null;
  const [profile, setProfile] = useState<OwnProfile | null>(null);
  const [draft, setDraft] = useState<ProfileDraft>(() => draftOf(user));
  const [loadFailed, setLoadFailed] = useState(false);
  const change = useCallback((patch: Partial<ProfileDraft>) => setDraft((current) => ({ ...current, ...patch })), []);
  const apply = useCallback((next: OwnProfile) => {
    setProfile(next);
    change({ phone: next.phone ?? '', timezone: next.timezone, aboutMe: next.aboutMe ?? '', custom: toFormValues(next.customFields) });
  }, [change]);
  const load = useCallback(() => {
    getOwnProfile().then((next) => { apply(next); setLoadFailed(false); }).catch(() => setLoadFailed(true));
  }, [apply]);
  useEffect(load, [load]);
  return { profile, setProfile, draft, change, apply, load, loadFailed };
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
  const userFields = useUserFieldViews('own');
  const { profile, setProfile, draft, change, apply, load, loadFailed } = useProfileDraft();
  const [message, setMessage] = useMessage();
  const [fieldError, setFieldError] = useState<'phone' | null>(null);
  const [busy, setBusy] = useState(false);
  const failed = (text: string) => setMessage({ kind: 'error', text: t(text) });

  async function save(event: FormEvent) {
    event.preventDefault();
    if (!profile) return;
    const renamed = editable && JSON.stringify(draft.identity) !== JSON.stringify(identityOf(user));
    const saving = { draft, profile, user, renamed, fields: userFields.fields };
    const problem = problemOf(saving, i18n.language, t);
    setFieldError(problem && 'field' in problem ? problem.field : null);
    if (problem) { setMessage('text' in problem ? { kind: 'error', text: problem.text } : null); return; }
    setBusy(true);
    try {
      const { next, newLocale, sessionChanged } = await storeProfile(saving);
      if (newLocale) await i18n.changeLanguage(newLocale);
      apply(next);
      setMessage({ kind: 'ok', text: t('security.profileSaved') });
      if (sessionChanged) {
        savedNoticePending = true;
        await session.refreshUser();
      }
    } catch (error) {
      const conflict = error instanceof ApiClientError && error.status === 409;
      if (conflict) load();
      failed(!conflict ? 'security.profileSaveError' : renamed ? 'profilePage.emailTaken' : 'security.profileConflict');
    } finally {
      setBusy(false);
    }
  }

  async function changePhoto(action: () => Promise<OwnProfile>) {
    setBusy(true);
    try {
      setProfile(await action());
      setMessage(null);
    } catch {
      failed('security.photoError');
    } finally {
      setBusy(false);
    }
  }

  function choosePhoto(file: File) {
    if (!PHOTO_TYPES.includes(file.type)) return failed('security.photoBadType');
    if (file.size > PHOTO_MAX_BYTES) return failed('security.photoTooBig');
    void changePhoto(() => uploadOwnPhoto(file));
  }

  return (
    <section className={className} aria-labelledby="own-profile-title">
      <h2 id="own-profile-title">{t('profilePage.tab.me')}</h2>
      {loadFailed ? <p className="admin-form__error" role="alert">{t('security.profileLoadError')}</p> : null}
      {profile ? (
        <form className="pf-form" noValidate onSubmit={(event) => void save(event)}>
          <div className="pf-grid">
            <IdentityFields afterEmail={<div className="pf-field"><PhoneField invalid={fieldError === 'phone'} onChange={(phone) => { change({ phone }); setFieldError(null); }} value={draft.phone} /></div>} editable={editable} onChange={(identity) => change({ identity })} value={draft.identity} />
            <TimeZoneField onChange={(timezone) => change({ timezone })} saved={profile.timezone} value={draft.timezone} />
          </div>
          {editable ? null : <p className="rp-muted">{t('security.profileReadonly')}</p>}
          <LanguageAndColour locale={draft.locale} onLocale={(locale) => change({ locale })} onTone={(tone) => change({ tone })} tone={draft.tone} />
          <PhotoRow busy={busy} onFile={choosePhoto} onRemove={() => void changePhoto(removeOwnPhoto)} profile={profile} />
          <AboutField onChange={(aboutMe) => change({ aboutMe })} value={draft.aboutMe} />
          {userFields.fields.length > 0 ? <fieldset className="pf-custom"><legend>{t('userFields.profileSection')}</legend><CustomFieldInputs fields={userFields.fields} values={draft.custom} idPrefix="own-field" onChange={(key, value) => change({ custom: { ...draft.custom, [key]: value } })} /></fieldset> : null}
          <div className="admin-form__actions">
            <button className="admin-btn admin-btn--primary" disabled={busy} type="submit"><LineIcon name="save" size={16} /> {busy ? t('security.profileSaving') : t('security.profileSave')}</button>
            {message ? <span role={message.kind === 'error' ? 'alert' : 'status'}>{message.text}</span> : null}
          </div>
        </form>
      ) : loadFailed ? null : <p role="status">{t('security.loading')}</p>}
    </section>
  );
}
