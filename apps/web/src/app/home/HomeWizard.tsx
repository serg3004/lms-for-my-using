import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';

import type { AdminHome } from '../../shared/api/adminHome.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { Button } from '../../shared/ui.js';
import { readOnboardingHidden, writeOnboardingHidden } from './model.js';

const STEPS = [
  { key: 'structure', href: '/admin/departments' },
  { key: 'people', href: '/admin/users' },
  { key: 'course', href: '/admin/courses' },
  { key: 'assignment', href: '/admin/assignments' },
] as const;

/** «Начало работы»: four steps of setting up the platform, each a link; the card can be hidden for good. */
export function HomeWizard({ onboarding, onTour }: { onboarding: AdminHome['onboarding']; onTour: () => void }) {
  const { t } = useTranslation();
  const [hidden, setHidden] = useState(readOnboardingHidden);
  const done = STEPS.filter((step) => onboarding[step.key]).length;
  if (hidden) return null;
  return (
    <section aria-labelledby="hm-start" className="hd-card hd-wiz">
      <div className="hd-card__head">
        <div>
          <h2 className="hd-card__title" id="hm-start">{t('shell.onboarding.title')}</h2>
          <small>{t('shell.onboarding.progress', { done, total: STEPS.length })}</small>
        </div>
        <span className="hd-card__actions">
          <Button onClick={onTour} size="sm" type="button" variant="secondary"><LineIcon name="bot" size={16} />{t('shell.onboarding.tour')}</Button>
          <button aria-label={t('shell.onboarding.hideLabel')} className="hd-iconbtn" onClick={() => { writeOnboardingHidden(true); setHidden(true); }} title={t('shell.onboarding.hide')} type="button"><LineIcon name="x" size={18} /></button>
        </span>
      </div>
      <ol className="hd-card__body hd-wiz__steps">
        {STEPS.map((step, index) => (
          <li key={step.key}>
            <Link className={`hd-step${onboarding[step.key] ? ' is-done' : ''}`} to={step.href}>
              <span aria-hidden="true" className="hd-step__mark">{onboarding[step.key] ? <LineIcon name="check" size={16} /> : index + 1}</span>
              <span className="hd-step__text"><b>{t(`shell.onboarding.${step.key}.title`)}</b><small>{t(`shell.onboarding.${step.key}.text`)}</small></span>
            </Link>
          </li>
        ))}
      </ol>
    </section>
  );
}
