import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { LineIcon } from '../../shared/lineIcons.js';
import { useSession } from '../../shared/session.js';
import { passwordMeter, passwordRules, policyLevel, policyScore, type PolicyForm } from './passwordPolicyLogic.js';

export function Strength({ form }: { form: PolicyForm }) {
  const { t } = useTranslation();
  const score = policyScore(form);
  const level = policyLevel(score);
  const circumference = 2 * Math.PI * 42;
  return (
    <section className="admin-card pp-card" aria-labelledby="pp-strength-title">
      <h2 id="pp-strength-title">{t('passwordPolicy.strengthTitle')}</h2>
      <div className="pp-strength">
        <svg aria-hidden="true" className="pp-ring" viewBox="0 0 92 92">
          <circle className="pp-ring__track" cx="46" cy="46" fill="none" r="42" strokeWidth="8" />
          <circle className={`pp-ring__value pp-ring__value--${level}`} cx="46" cy="46" fill="none" r="42" strokeDasharray={`${(score / 100) * circumference} ${circumference}`} strokeLinecap="round" strokeWidth="8" transform="rotate(-90 46 46)" />
          <text className="pp-ring__text" dominantBaseline="central" textAnchor="middle" x="50%" y="50%">{score}%</text>
        </svg>
        <div>
          <strong role="status">{t(`passwordPolicy.level.${level}`)}</strong>
          <p className="rp-muted">{t(level === 'strong' ? 'passwordPolicy.levelHintStrong' : 'passwordPolicy.levelHintWeak')}</p>
        </div>
      </div>
    </section>
  );
}

export function Checker({ form }: { form: PolicyForm }) {
  const { t } = useTranslation();
  const { currentUser } = useSession();
  const [sample, setSample] = useState('');
  const [show, setShow] = useState(false);
  const rules = useMemo(() => passwordRules(sample, form, currentUser ?? undefined), [sample, form, currentUser]);
  const meter = passwordMeter(sample);
  return (
    <section className="admin-card pp-card" aria-labelledby="pp-checker-title">
      <div className="pp-head">
        <h2 id="pp-checker-title">{t('passwordPolicy.checkerTitle')}</h2>
        <small className="rp-muted">{t('passwordPolicy.checkerHint')}</small>
      </div>
      <div className="pp-checker">
        <label className="pp-sample">
          <span className="rp-sr">{t('passwordPolicy.checkerLabel')}</span>
          <LineIcon name="lock" />
          <input autoComplete="off" onChange={(event) => setSample(event.target.value)} placeholder={t('passwordPolicy.checkerPlaceholder')} type={show ? 'text' : 'password'} value={sample} />
        </label>
        <label className="pp-show"><input checked={show} onChange={(event) => setShow(event.target.checked)} type="checkbox" /><span>{t('passwordPolicy.showSample')}</span></label>
        <div aria-label={t(`passwordPolicy.meter.${meter}`)} className="pp-meter" role="img">
          {[0, 1, 2, 3].map((index) => <i className={sample && index < meter ? `pp-meter__on pp-meter__on--${meter}` : undefined} key={index} />)}
        </div>
        <p className="pp-verdict">{sample ? t(`passwordPolicy.meter.${meter}`) : t('passwordPolicy.meterEmpty')}</p>
        <ul className="pp-rules">
          {rules.map((rule) => {
            const state = sample ? (rule.ok ? 'ok' : 'bad') : 'idle';
            return (
              <li className={`pp-rule pp-rule--${state}`} key={rule.key}>
                <span aria-hidden="true" className="pp-rule__icon"><LineIcon name={state === 'ok' ? 'check' : state === 'bad' ? 'x' : 'lock'} /></span>
                <span>{t(`passwordPolicy.rule.${rule.key}`, { count: rule.n ?? 0 })}{sample ? <span className="rp-sr"> — {t(rule.ok ? 'passwordPolicy.ruleMet' : 'passwordPolicy.ruleNotMet')}</span> : null}</span>
              </li>
            );
          })}
        </ul>
      </div>
    </section>
  );
}
