import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';

import { CardBanner, CardCourses, CardHistory, CardNumbers } from '../features/admin-people/CardParts.js';
import { AssignCourseWindow } from '../features/admin-people/AssignCourseWindow.js';
import { PersonSelect } from '../features/admin-people/PersonSelect.js';
import { usePeopleChoice } from '../features/admin-people/usePeopleChoice.js';
import { getEmployeeOverview, type EmployeeOverview } from '../shared/api/employeeCard.js';
import { AdminPageHeader, AdminPageLayout, type AdminNavItem } from '../shared/adminPage.js';
import { LineIcon } from '../shared/lineIcons.js';
import { useRights } from '../shared/rights.js';
import { Button, PageState } from '../shared/ui.js';

type Loaded = { status: 'loading' } | { status: 'error' } | { status: 'loaded'; data: EmployeeOverview };

/** Stage 28.4: «Карточка сотрудника» of the reference, everything about one person on one screen. */
export function AdminEmployeeCardPage() {
  const { t } = useTranslation();
  const rights = useRights();
  const choice = usePeopleChoice();
  const [state, setState] = useState<Loaded>({ status: 'loading' });
  const [assigning, setAssigning] = useState(false);
  const [version, setVersion] = useState(0);
  const personId = choice.person?.id ?? null;
  const navItems: AdminNavItem[] = [
    { label: t('admin.title', 'Admin dashboard'), href: '/admin' },
    { label: t('people.nav.employeeCard'), href: '/admin/employee-card', isCurrent: true },
  ];

  useEffect(() => {
    if (choice.people === null) return undefined;
    if (!personId) { setState({ status: 'error' }); return undefined; }
    let active = true;
    setState({ status: 'loading' });
    getEmployeeOverview(personId).then((data) => { if (active) setState({ status: 'loaded', data }); }).catch(() => { if (active) setState({ status: 'error' }); });
    return () => { active = false; };
  }, [choice.people, personId, version]);

  const data = state.status === 'loaded' ? state.data : null;

  return (
    <AdminPageLayout brandLabel={t('admin.navLink', 'Admin')} navItems={navItems} sidebarLabel={t('admin.sidebarLabel', 'Admin navigation')}>
      <div className="hd-page lr-page">
        <AdminPageHeader
          action={choice.people && choice.people.length > 0 ? <PersonSelect onChange={choice.choose} people={choice.people} value={personId} /> : undefined}
          eyebrow={t('people.manageEyebrow')}
          subtitle={t('people.card.subtitle')}
          title={t('people.nav.employeeCard')}
        />
        {state.status === 'loading' ? <PageState message={t('people.card.loading')} variant="loading" /> : null}
        {state.status === 'error' ? <PageState message={t('people.card.error')} variant="error" /> : null}
        {data ? <>
          <CardBanner subject={data.subject} />
          <CardNumbers counts={data.counts} />
          <div className="split2"><CardCourses courses={data.courses} /><CardHistory history={data.history} /></div>
          <div className="ucact">
            {rights.assign ? <Button disabled={!choice.person} onClick={() => setAssigning(true)} type="button" variant="secondary"><LineIcon name="calendar" size={16} /> {t('people.card.assign')}</Button> : null}
            <Link className="ds-button ds-button--secondary ds-button--md" to={`/admin/badge?user=${encodeURIComponent(data.subject.id)}`}><LineIcon name="shield" size={16} /> {t('people.card.badge')}</Link>
          </div>
        </> : null}
      </div>
      {assigning && choice.person ? <AssignCourseWindow onClose={() => setAssigning(false)} onDone={() => { setAssigning(false); setVersion((current) => current + 1); }} person={choice.person} /> : null}
    </AdminPageLayout>
  );
}
