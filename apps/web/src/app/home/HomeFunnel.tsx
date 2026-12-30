import { useTranslation } from 'react-i18next';

import type { AdminHome } from '../../shared/api/adminHome.js';

// Each bar with the colour of its number: white on the dark bar, near black on the light ones (WCAG AA).
const FUNNEL = [['assigned', '#4f46e5', '#ffffff'], ['started', '#0ea5e9', '#0b1020'], ['passed', '#10b981', '#0b1020'], ['certificates', '#f59e0b', '#0b1020']] as const;

const share = (part: number, whole: number) => Math.round((part / Math.max(1, whole)) * 100);

/** «Воронка обучения»: from an assignment to a certificate; every bar says its number, the right side its share of the step before. */
export function HomeFunnel({ funnel }: { funnel: AdminHome['funnel'] }) {
  const { t } = useTranslation();
  return (
    <section aria-labelledby="hm-funnel" className="hd-card">
      <div className="hd-card__head"><div><h2 className="hd-card__title" id="hm-funnel">{t('admin.home.funnel.title', 'Learning funnel')}</h2><small>{t('admin.home.funnel.hint')}</small></div></div>
      <div className="hd-funnel">
        {FUNNEL.map(([key, color, ink], index) => {
          const value = funnel[key];
          const before = index > 0 ? funnel[FUNNEL[index - 1]![0]] : value;
          return (
            <div className="hd-funnel__row" key={key}>
              <b>{t(`admin.home.funnel.${key}`, key)}</b>
              <span aria-hidden="true" className="hd-funnel__track"><i style={{ width: `${funnel.assigned ? Math.max(8, (value / funnel.assigned) * 100) : 0}%`, background: color, color: ink }}>{value}</i></span>
              <small>{index > 0 ? `${share(value, before)}%` : '100%'}</small>
            </div>
          );
        })}
      </div>
    </section>
  );
}

/** «Подразделения»: the share of finished assignments by department, green from 60 %, red under 35 %. */
export function HomeDepartments({ departments }: { departments: AdminHome['departments'] }) {
  const { t } = useTranslation();
  const tone = (percent: number) => (percent >= 60 ? 'ok' : percent < 35 ? 'bad' : 'warn');
  return (
    <section aria-labelledby="hm-departments" className="hd-card">
      <div className="hd-card__head"><div><h2 className="hd-card__title" id="hm-departments">{t('admin.home.departments.title', 'Departments')}</h2><small>{t('admin.home.departments.hint')}</small></div></div>
      {departments.length === 0 ? <p className="hd-empty">{t('admin.home.departments.empty', 'No departments with assignments yet.')}</p> : (
        <div className="hd-depts">
          {departments.map((item) => (
            <div className="hd-depts__row" key={item.id}>
              <span>{item.name}</span>
              <span aria-hidden="true" className={`hd-bar hd-bar--${tone(item.percent)}`}><i style={{ width: `${item.percent}%` }} /></span>
              <b>{item.percent}%</b>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
