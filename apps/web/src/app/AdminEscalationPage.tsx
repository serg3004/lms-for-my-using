import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { LogCard } from '../features/escalation/LogCard.js';
import { NewRuleDialog } from '../features/escalation/NewRuleDialog.js';
import { RulesCard } from '../features/escalation/RulesCard.js';
import { useEscalationActions } from '../features/escalation/useEscalationActions.js';
import { AdminPageHeader, AdminPageLayout, type AdminNavItem } from '../shared/adminPage.js';
import { listEscalationLog, listEscalationRules } from '../shared/api/escalation.js';
import { ConfirmDialog } from '../shared/ConfirmDialog.js';
import { PageState } from '../shared/ui.js';
import { useAsyncData } from '../shared/useAsyncData.js';

function Content() {
  const { t, i18n } = useTranslation();
  const lang = (i18n.resolvedLanguage ?? i18n.language ?? 'en').slice(0, 2);
  const messages = {
    unauthenticated: t('admin.sessionExpired', 'Your session expired. Sign in again.'),
    error: t('admin.escalation.loadError', 'Unable to load the rules. Try again later.'),
  };
  const rules = useAsyncData((signal) => listEscalationRules(signal), [], messages);
  const log = useAsyncData((signal) => listEscalationLog(signal), [], messages);
  const [creating, setCreating] = useState(false);
  const { removing, setRemoving, running, notice, toggle, remove, check } = useEscalationActions(rules, log);

  if (rules.state.status === 'loading') return <PageState message={t('admin.escalation.loading', 'Loading the rules...')} variant="loading" />;
  if (rules.state.status !== 'loaded') return <PageState message={rules.state.status === 'notFound' ? '' : rules.state.message} title={t('admin.escalation.title', 'Notifications and escalations')} variant="error" />;

  return (
    <div className="es-page">
      {notice ? <p className={`rp-note rp-note--${notice.tone}`} role={notice.tone === 'error' ? 'alert' : 'status'}>{notice.text}</p> : null}
      <RulesCard
        onCheck={() => { void check(); }}
        onNew={() => setCreating(true)}
        onRemove={setRemoving}
        onToggle={(rule) => { void toggle(rule); }}
        rules={rules.state.data}
        running={running}
      />
      {log.state.status === 'loaded' ? <LogCard items={log.state.data} lang={lang} /> : log.state.status === 'loading' ? <p className="hm-muted" role="status">{t('admin.escalation.loading', 'Loading the rules...')}</p> : <p role="alert">{t('admin.escalation.logError', 'Unable to load the journal.')}</p>}
      {creating ? <NewRuleDialog onClose={() => setCreating(false)} onCreated={() => { setCreating(false); void rules.refresh(); }} /> : null}
      <ConfirmDialog
        cancelLabel={t('common.cancel', 'Cancel')}
        confirmLabel={t('admin.escalation.delete', 'Delete')}
        danger
        message={t('admin.escalation.deleteMessage', 'Notices by it will not be sent.')}
        onCancel={() => setRemoving(null)}
        onConfirm={() => { void remove(); }}
        open={removing !== null}
        title={t('admin.escalation.deleteTitle', 'Delete the rule?')}
      />
    </div>
  );
}

export function AdminEscalationPage(): ReactNode {
  const { t } = useTranslation();
  const navItems: AdminNavItem[] = [
    { label: t('admin.navLink', 'Admin'), href: '/admin' },
    { label: t('admin.escalation.title', 'Notifications and escalations'), href: '/admin/escalation', isCurrent: true },
  ];
  return (
    <AdminPageLayout brandLabel={t('admin.navLink', 'Admin')} navItems={navItems} sidebarLabel={t('admin.sidebarLabel', 'Admin navigation')}>
      <AdminPageHeader
        eyebrow={t('admin.escalation.eyebrow', 'Settings')}
        subtitle={t('admin.escalation.subtitle', 'Whom and when to warn if a deadline is missed or a check found a serious violation.')}
        title={t('admin.escalation.title', 'Notifications and escalations')}
      />
      <Content />
    </AdminPageLayout>
  );
}
