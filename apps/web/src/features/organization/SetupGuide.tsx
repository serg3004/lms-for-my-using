import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import { LineIcon } from '../../shared/lineIcons.js';
import { Button } from '../../shared/ui.js';
import { useOrg } from './orgContext.js';

/** What is left to set up, in the order it is done. It goes away when every step is done. */
export function SetupGuide({ positions, onPaste }: { positions: number; onPaste: () => void }) {
  const { t } = useTranslation();
  const { index, openNewDepartment } = useOrg();
  const steps: { key: 'departments' | 'positions' | 'people' | 'heads'; done: boolean; action?: ReactNode }[] = [
    { key: 'departments', done: index.departments.length > 0, action: <><Button onClick={() => openNewDepartment(null)} size="sm" type="button" variant="secondary">{t('org.guide.addOne')}</Button><Button onClick={onPaste} size="sm" type="button">{t('org.paste.open')}</Button></> },
    { key: 'positions', done: positions > 0, action: <Link className="ds-button ds-button--secondary ds-button--sm" to="/admin/positions">{t('org.guide.openPositions')}</Link> },
    // The administrator who sets things up is already there.
    { key: 'people', done: index.people.length > 1, action: <Link className="ds-button ds-button--secondary ds-button--sm" to="/admin/users/import">{t('org.guide.openImport')}</Link> },
    { key: 'heads', done: index.departments.some((department) => department.headId) },
  ];
  if (steps.every((step) => step.done)) return null;
  return (
    <section aria-label={t('org.guide.title')} className="hd-card">
      <header className="og-head"><div><h2>{t('org.guide.title')}</h2><small>{t('org.guide.lead')}</small></div></header>
      <div className="og-body">
        <ol className="og-steps">
          {steps.map((step, position) => (
            <li key={step.key}>
              <span aria-hidden="true" className={`og-mark${step.done ? '' : ' og-mark--warn'}`}>{step.done ? <LineIcon name="check" size={15} /> : position + 1}</span>
              <div>
                <b>{t(`org.guide.${step.key}`)}</b>
                <small>{step.done ? t('org.guide.done') : t(`org.guide.${step.key}Hint`)}</small>
              </div>
              {!step.done && step.action ? <span className="og-actions">{step.action}</span> : null}
            </li>
          ))}
        </ol>
      </div>
    </section>
  );
}
