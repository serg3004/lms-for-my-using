import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { BadgePreview, MarksCard } from '../features/admin-people/BadgeParts.js';
import { BadgeSheet } from '../features/admin-users/BadgeSheet.js';
import { qrSvg } from '../features/admin-checklists/publicQr.js';
import { badgeLink } from '../features/badge/badgeToken.js';
import { PersonSelect } from '../features/admin-people/PersonSelect.js';
import { ScanWindow } from '../features/admin-people/ScanWindow.js';
import { useCardMarks } from '../features/admin-people/useCardMarks.js';
import { usePeopleChoice } from '../features/admin-people/usePeopleChoice.js';
import type { IssuedBadge } from '../shared/api/badge.js';
import { getEmployeeOverview, type EmployeeOverview } from '../shared/api/employeeCard.js';
import { AdminPageHeader, AdminPageLayout, type AdminNavItem } from '../shared/adminPage.js';
import { useRights } from '../shared/rights.js';
import { PageState } from '../shared/ui.js';

/** The people a badge can be printed for: the same rule as in the users list. */
const BADGE_ROLES = ['learner', 'mentor', 'instructor'];

/** Stage 28.4: «Бейдж и QR» of the reference: the badge of a person with its code, and the marks of presence made by scanning. */
export function AdminBadgePage() {
  const { t } = useTranslation();
  const rights = useRights();
  const choice = usePeopleChoice();
  const [overview, setOverview] = useState<EmployeeOverview | null>(null);
  const [issued, setIssued] = useState<IssuedBadge | null>(null);
  const [scanning, setScanning] = useState(false);
  const personId = choice.person?.id ?? null;
  const [marks, reloadMarks] = useCardMarks(personId);
  const navItems: AdminNavItem[] = [
    { label: t('admin.title', 'Admin dashboard'), href: '/admin' },
    { label: t('people.nav.badge'), href: '/admin/badge', isCurrent: true },
  ];

  useEffect(() => {
    setOverview(null);
    setIssued(null);
    if (!personId) return undefined;
    let active = true;
    getEmployeeOverview(personId).then((data) => { if (active) setOverview(data); }).catch(() => undefined);
    return () => { active = false; };
  }, [personId]);

  const subject = overview?.subject;
  const canIssue = Boolean(subject && subject.status === 'active' && subject.roles.length > 0 && subject.roles.every((role) => BADGE_ROLES.includes(role)));
  const code = issued ? `data:image/svg+xml;charset=utf-8,${encodeURIComponent(qrSvg(badgeLink(issued.token)))}` : null;

  return (
    <AdminPageLayout brandLabel={t('admin.navLink', 'Admin')} navItems={navItems} sidebarLabel={t('admin.sidebarLabel', 'Admin navigation')}>
      <div className="hd-page lr-page">
        <AdminPageHeader
          action={choice.people && choice.people.length > 0 ? <PersonSelect onChange={choice.choose} people={choice.people} value={personId} /> : undefined}
          eyebrow={t('people.manageEyebrow')}
          subtitle={t('people.badge.subtitle')}
          title={t('people.nav.badge')}
        />
        {choice.people === null ? <PageState message={t('people.card.loading')} variant="loading" /> : null}
        {choice.failed ? <PageState message={t('people.card.error')} variant="error" /> : null}
        {subject ? <div className="split2">
          <BadgePreview canIssue={canIssue} code={code} subject={subject} />
          <MarksCard marks={marks} onScan={() => setScanning(true)}>
            {canIssue && rights.badges ? <div className="ucact"><BadgeSheet key={subject.id} onIssued={(cards) => setIssued(cards[0] ?? null)} single userIds={[subject.id]} /></div> : null}
          </MarksCard>
        </div> : null}
      </div>
      {scanning ? <ScanWindow onClose={() => setScanning(false)} onMark={(mark) => { if (choice.people?.some((person) => person.id === mark.userId)) choice.choose(mark.userId); reloadMarks(); }} /> : null}
    </AdminPageLayout>
  );
}
