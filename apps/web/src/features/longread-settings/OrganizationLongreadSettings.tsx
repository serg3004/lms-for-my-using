import { useId, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { getDefaultLongreadTheme } from '../../shared/api/longreads.js';
import { getOrganizationFeatures, saveOrganizationFeatures } from '../../shared/api/organizations.js';
import { useSession } from '../../shared/session.js';
import { useAsyncData } from '../../shared/useAsyncData.js';
import './settings.css';

export function useOrganizationLongreads(onChanged?: () => Promise<void>) {
  const { currentUser } = useSession();
  const { t } = useTranslation();
  const organizationId = currentUser?.organizationId;
  const canManage = currentUser?.roles.includes('admin') ?? false;
  const { state, reload, mutate } = useAsyncData(
    () => organizationId ? getOrganizationFeatures(organizationId) : Promise.resolve({ longreadEnabled: false }),
    [organizationId],
    { error: t('longreadSettings.loadError'), unauthenticated: t('admin.lessons.sessionExpired') },
  );
  const theme = useAsyncData(() => canManage ? getDefaultLongreadTheme() : Promise.resolve({ theme: null }), [canManage], { error: '', unauthenticated: '' });
  const [pending, setPending] = useState<boolean | null>(null);
  const [error, setError] = useState(false);
  const busy = useRef(false);

  async function change(enabled: boolean) {
    if (!organizationId || !canManage || state.status !== 'loaded' || busy.current) return;
    busy.current = true; setPending(enabled); setError(false);
    try {
      const features = await saveOrganizationFeatures(organizationId, { longreadEnabled: enabled });
      mutate(() => features);
      await onChanged?.();
    } catch { setError(true); }
    finally { busy.current = false; setPending(null); }
  }

  const enabled = state.status === 'loaded' && state.data.longreadEnabled;
  return { state, theme: theme.state.status === 'loaded' ? theme.state.data.theme !== null : null, enabled, checked: pending ?? enabled, canManage, saving: pending !== null, error, change, reload };
}

/** The collapsible «Longread settings» block under the lists of courses and tasks. */
export function LongreadSettingsPanel({ feature }: { feature: ReturnType<typeof useOrganizationLongreads> }) {
  const { t } = useTranslation();
  return (
    <details className="lib-settings" open>
      <summary>{t('admin.courses.longreadSettings', 'Longread settings')}</summary>
      <OrganizationLongreadSettings feature={feature} />
    </details>
  );
}

export function OrganizationLongreadSettings({ feature }: { feature: ReturnType<typeof useOrganizationLongreads> }) {
  const { t } = useTranslation();
  const id = useId();
  if (!feature.canManage) return null;
  return <section className="admin-card lr-org" aria-labelledby={`${id}-title`}>
    <h2 id={`${id}-title`}>{t('longreadSettings.title')}</h2>
    <p id={`${id}-help`}>{t('longreadSettings.help')}</p>
    {feature.state.status === 'loaded' ? <>
      <label className="lr-org__check">
        <input type="checkbox" checked={feature.checked} disabled={feature.saving} aria-describedby={`${id}-hint`} onChange={(event) => void feature.change(event.target.checked)} />
        <span>{t('admin.lessons.longreadEnabled')}<small id={`${id}-hint`}>{t('longreadSettings.enableHint')}</small></span>
      </label>
      <p className={`lr-org__note${feature.checked ? ' lr-org__note--on' : ''}`}>{t(feature.checked ? 'longreadSettings.noteOn' : 'longreadSettings.noteOff')}</p>
      {feature.theme !== null && <p className="lr-org__theme">{t(feature.theme ? 'longreadSettings.themeSet' : 'longreadSettings.themeNone')} {t('longreadSettings.themeHow')} <Link to="/admin/longreads">{t('longreadSettings.themeOpen')}</Link></p>}
      {feature.saving && <p role="status">{t('common.saving')}</p>}
      {feature.error && <p role="alert">{t('longreadSettings.saveError')}</p>}
    </> : feature.state.status === 'loading' ? <p role="status">{t('longreadSettings.loading')}</p> : <div role="alert">
      <p>{t('longreadSettings.loadError')}</p>
      <button type="button" className="admin-btn admin-btn--secondary" onClick={() => void feature.reload()}>{t('longread.retry')}</button>
    </div>}
  </section>;
}
