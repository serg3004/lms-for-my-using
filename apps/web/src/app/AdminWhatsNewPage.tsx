import { useTranslation } from 'react-i18next';

import { changelogLanguage, listChangelog, type ChangelogEntry } from '../shared/api/changelog.js';
import { AdminPageHeader, AdminPageLayout, type AdminNavItem } from '../shared/adminPage.js';
import { Badge, EmptyState, PageState } from '../shared/ui.js';
import { useAsyncData } from '../shared/useAsyncData.js';

/** "What's new" for administrators (PR 603): the entries of CHANGELOG.md in the language of the interface, newest first. */
export function AdminWhatsNewPage() {
  const { t, i18n } = useTranslation();
  const language = changelogLanguage(i18n.resolvedLanguage ?? i18n.language);

  const navItems: AdminNavItem[] = [
    { label: t('admin.title', 'Admin dashboard'), href: '/admin' },
    { label: t('admin.whatsNew.title', "What's new"), href: '/admin/whats-new', isCurrent: true },
  ];

  const { state, reload } = useAsyncData<ChangelogEntry[]>(
    async () => (await listChangelog()).items,
    [],
    {
      unauthenticated: t('admin.whatsNew.sessionExpired', 'Your session expired. Sign in again.'),
      error: t('admin.whatsNew.loadError', 'Unable to load the list of changes.'),
    },
  );

  let body;
  if (state.status === 'loading') {
    body = <PageState message={t('admin.whatsNew.loading', 'Loading changes...')} variant="loading" />;
  } else if (state.status !== 'loaded') {
    body = (
      <PageState
        message={state.message}
        variant="error"
        action={<button className="admin-btn admin-btn--secondary" type="button" onClick={() => void reload()}>{t('admin.whatsNew.retry', 'Try again')}</button>}
      />
    );
  } else if (state.data.length === 0) {
    body = <EmptyState message={t('admin.whatsNew.empty', 'No changes yet.')} />;
  } else {
    body = (
      <ul className="scale-cards">
        {state.data.map((entry) => (
          <li key={`${entry.pr}-${entry.title}`} className="admin-card">
            <div>
              <Badge>{t(`admin.whatsNew.sections.${entry.section}`, entry.section)}</Badge>
              {' '}
              <span>{t('admin.whatsNew.pr', 'PR {{number}}', { number: entry.pr })}</span>
            </div>
            <p>{entry.texts[language]}</p>
          </li>
        ))}
      </ul>
    );
  }

  return (
    <AdminPageLayout
      brandLabel={t('admin.navLink', 'Admin')}
      sidebarLabel={t('admin.sidebarLabel', 'Admin navigation')}
      navItems={navItems}
    >
      <AdminPageHeader
        eyebrow={t('admin.whatsNew.eyebrow', 'Product')}
        title={t('admin.whatsNew.title', "What's new")}
        subtitle={t('admin.whatsNew.subtitle', 'What changed in the app and what to tell your staff.')}
      />
      {body}
    </AdminPageLayout>
  );
}
