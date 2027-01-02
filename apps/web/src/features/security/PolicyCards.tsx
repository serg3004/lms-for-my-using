import { useTranslation } from 'react-i18next';

import { TWO_FACTOR_ROLES } from '../../shared/api/security.js';
import { SettingsCard as Card, SettingsSlider as Slider, SettingsToggle as Toggle } from '../../shared/settingsParts.js';
import type { PolicyForm } from './passwordPolicyLogic.js';

type CardProps = { form: PolicyForm; patch: (changes: Partial<PolicyForm>) => void };

function Composition({ form, patch }: CardProps) {
  const { t } = useTranslation();
  return (
    <Card title={t('passwordPolicy.compositionTitle')}>
      <Slider id="pp-min" label={t('passwordPolicy.minLength')} max={32} min={5} onChange={(min) => patch({ min })} unit={t('passwordPolicy.unitChars')} value={form.min} />
      <div className="pp-toggles">
        <Toggle checked={form.up} id="pp-up" label={t('passwordPolicy.upper')} onChange={(up) => patch({ up })} />
        <Toggle checked={form.low} id="pp-low" label={t('passwordPolicy.lower')} onChange={(low) => patch({ low })} />
        <Toggle checked={form.dig} id="pp-dig" label={t('passwordPolicy.digits')} onChange={(dig) => patch({ dig })} />
        <Toggle checked={form.spec} hint={t('passwordPolicy.specialHint')} id="pp-spec" label={t('passwordPolicy.special')} onChange={(spec) => patch({ spec })} />
        <Toggle checked={form.common} hint={t('passwordPolicy.commonHint')} id="pp-common" label={t('passwordPolicy.common')} onChange={(common) => patch({ common })} />
        <Toggle checked={form.pers} id="pp-pers" label={t('passwordPolicy.personal')} onChange={(pers) => patch({ pers })} />
      </div>
    </Card>
  );
}

function Term({ form, patch }: CardProps) {
  const { t } = useTranslation();
  return (
    <Card title={t('passwordPolicy.termTitle')}>
      <Slider hint={t('passwordPolicy.expHint')} id="pp-exp" label={t('passwordPolicy.exp')} max={365} min={0} never={t('passwordPolicy.never')} onChange={(exp) => patch({ exp })} unit={t('passwordPolicy.unitDays')} value={form.exp} />
      <Slider id="pp-hist" label={t('passwordPolicy.hist')} max={12} min={0} onChange={(hist) => patch({ hist })} unit={t('passwordPolicy.unitPasswords')} value={form.hist} />
      <Slider id="pp-fails" label={t('passwordPolicy.fails')} max={15} min={3} onChange={(fails) => patch({ fails })} unit={t('passwordPolicy.unitTries')} value={form.fails} />
      <Slider id="pp-lock" label={t('passwordPolicy.lock')} max={120} min={1} onChange={(lock) => patch({ lock })} unit={t('passwordPolicy.unitMinutes')} value={form.lock} />
      <Slider id="pp-idle" label={t('passwordPolicy.idle')} max={240} min={0} never={t('passwordPolicy.never')} onChange={(idle) => patch({ idle })} title={t('passwordPolicy.idleHint')} unit={t('passwordPolicy.unitMinutes')} value={form.idle} />
    </Card>
  );
}

function TwoStep({ form, patch }: CardProps) {
  const { t } = useTranslation();
  return (
    <Card subtitle={t('passwordPolicy.mfaHint')} title={t('passwordPolicy.mfaTitle')}>
      <div className="pp-toggles">
        {TWO_FACTOR_ROLES.map((role) => (
          <Toggle checked={form.mfa[role]} hint={t('passwordPolicy.mfaRequired')} id={`pp-mfa-${role}`} key={role} label={t(`passwordPolicy.role.${role}`)} onChange={(value) => patch({ mfa: { ...form.mfa, [role]: value } })} />
        ))}
      </div>
    </Card>
  );
}

/** What a password is made of, how long it lives, and who signs in in two steps. */
export function PolicyCards(props: CardProps) {
  return (
    <>
      <Composition {...props} />
      <Term {...props} />
      <TwoStep {...props} />
    </>
  );
}
