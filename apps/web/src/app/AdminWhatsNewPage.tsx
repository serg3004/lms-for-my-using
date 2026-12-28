import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import { OfflineReadingCard } from '../features/longread-offline/OfflineReadingCard.js';
import { changelogLanguage, listChangelog, type ChangelogEntry, type ChangelogSection } from '../shared/api/changelog.js';
import { AdminPageHeader, AdminPageLayout, type AdminNavItem } from '../shared/adminPage.js';
import { LineIcon } from '../shared/lineIcons.js';
import { Badge, EmptyState, PageState } from '../shared/ui.js';
import { useAsyncData } from '../shared/useAsyncData.js';

const TONE: Record<ChangelogSection, 'success' | 'info' | 'warning'> = { Added: 'success', Changed: 'info', Fixed: 'warning', Security: 'warning' };
const PAGE = 8;

/** Entries are headed in Russian; in another language the first sentence of the entry stands for the heading. */
const headline = (entry: ChangelogEntry, language: string) => language === 'ru' ? entry.title : entry.texts[changelogLanguage(language)].split(/(?<=[.。!?])\s*/u)[0]!;

/** The list of changes, a page at a time. */
function useUpdates() {
  const { t, i18n } = useTranslation();
  const language = changelogLanguage(i18n.resolvedLanguage ?? i18n.language);
  const [shown, setShown] = useState(PAGE);
  const { state, reload } = useAsyncData<ChangelogEntry[]>(
    async () => (await listChangelog()).items,
    [],
    {
      unauthenticated: t('admin.whatsNew.sessionExpired', 'Your session expired. Sign in again.'),
      error: t('admin.whatsNew.loadError', 'Unable to load the list of changes.'),
    },
  );

  if (state.status === 'loading') {
    return <PageState message={t('admin.whatsNew.loading', 'Loading changes...')} variant="loading" />;
  }
  if (state.status !== 'loaded') {
    return (
      <PageState
        message={state.message}
        variant="error"
        action={<button className="admin-btn admin-btn--secondary" type="button" onClick={() => void reload()}>{t('admin.whatsNew.retry', 'Try again')}</button>}
      />
    );
  }
  if (state.data.length === 0) return <EmptyState message={t('admin.whatsNew.empty', 'No changes yet.')} />;
  return (
      <>
        <ul className="wn-list">
          {state.data.slice(0, shown).map((entry) => (
            <li key={`${entry.pr}-${entry.title}`}>
              <small>{t('admin.whatsNew.pr', 'PR {{number}}', { number: entry.pr })}</small>
              <details>
                <summary>{headline(entry, language)}</summary>
                <p>{entry.texts[language]}</p>
              </details>
              <Badge variant={TONE[entry.section]}>{t(`admin.whatsNew.sections.${entry.section}`, entry.section)}</Badge>
            </li>
          ))}
        </ul>
        {state.data.length > shown ? <button className="admin-btn admin-btn--secondary" onClick={() => setShown((value) => value + PAGE)} type="button">{t('admin.whatsNew.more', 'Show more')}</button> : null}
      </>
  );
}

/** Installing the app and reading without the internet. */
function Side() {
  const { t } = useTranslation();
  return (
    <div className="wn-side">
      <section aria-labelledby="wn-install" className="admin-card">
        <h2 className="wn-head" id="wn-install">{t('admin.whatsNew.installTitle', 'Install the app')}</h2>
        <p className="wn-hint"><LineIcon name="bot" size={16} /><span>{t('admin.whatsNew.installText', 'Open the platform in the phone browser and choose “Add to Home Screen”. An icon appears, and it opens like a normal app.')}</span></p>
        <Link className="admin-btn admin-btn--primary" to="/install"><LineIcon name="download" size={15} /> {t('admin.whatsNew.installButton', 'Show instructions')}</Link>
      </section>
      <OfflineReadingCard />
    </div>
  );
}

/** «What's new» for the staff: the entries of CHANGELOG.md, installing the app and reading without the internet. */
export function AdminWhatsNewPage() {
  const { t } = useTranslation();
  const updates = useUpdates();

  const navItems: AdminNavItem[] = [
    { label: t('admin.title', 'Admin dashboard'), href: '/admin' },
    { label: t('admin.whatsNew.title', "What's new"), href: '/admin/whats-new', isCurrent: true },
  ];

  return (
    <AdminPageLayout
      brandLabel={t('admin.navLink', 'Admin')}
      sidebarLabel={t('admin.sidebarLabel', 'Admin navigation')}
      navItems={navItems}
    >
      <AdminPageHeader
        eyebrow={t('admin.whatsNew.eyebrow', 'Help')}
        title={t('admin.whatsNew.title', "What's new")}
        subtitle={t('admin.whatsNew.subtitle', 'Recent changes of the platform and installing the app on a phone.')}
      />
      <div className="wn-grid">
        <section aria-labelledby="wn-updates" className="admin-card">
          <h2 className="wn-head" id="wn-updates">{t('admin.whatsNew.updates', 'Updates')}</h2>
          {updates}
        </section>
        <Side />
      </div>
    </AdminPageLayout>
  );
}
