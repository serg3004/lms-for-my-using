import { useTranslation } from 'react-i18next';

import type { EscalationRule } from '../../shared/api/escalation.js';
import { LineIcon } from '../../shared/lineIcons.js';
import { Button } from '../../shared/ui.js';
import { useEscalationTexts } from './useEscalationTexts.js';

type Props = {
  rules: EscalationRule[];
  running: boolean;
  onCheck: () => void;
  onNew: () => void;
  onToggle: (rule: EscalationRule) => void;
  onRemove: (rule: EscalationRule) => void;
};

export function RulesCard({ rules, running, onCheck, onNew, onToggle, onRemove }: Props) {
  const { t } = useTranslation();
  const texts = useEscalationTexts();
  return (
    <section aria-labelledby="es-rules" className="lr-card">
      <div className="lr-ch">
        <h2 id="es-rules">{t('admin.escalation.rules', 'Rules')}</h2>
        <span className="lr-sp" />
        <Button aria-busy={running || undefined} className="lr-btn" disabled={running} onClick={onCheck} size="sm" type="button" variant="secondary"><LineIcon name="refresh" size={16} />{running ? t('admin.escalation.checking', 'Checking...') : t('admin.escalation.checkNow', 'Check now')}</Button>
        <Button className="lr-btn" onClick={onNew} size="sm" type="button"><LineIcon name="plus" size={16} />{t('admin.escalation.newRule', 'New rule')}</Button>
      </div>
      {rules.length === 0 ? <div className="lr-cb"><p className="lr-empty">{t('admin.escalation.rulesEmpty', 'There are no rules yet. Press «New rule».')}</p></div> : (
        <div aria-labelledby="es-rules" className="nt-matrix-wrap" role="group" tabIndex={0}>
          <table className="lr-table es-table">
            <thead><tr>
              <th scope="col">{t('admin.escalation.colWhen', 'When')}</th>
              <th scope="col">{t('admin.escalation.colAfter', 'After')}</th>
              <th scope="col">{t('admin.escalation.colTo', 'To')}</th>
              <th scope="col">{t('admin.escalation.colHow', 'How')}</th>
              <th scope="col">{t('admin.escalation.colOn', 'On')}</th>
              <th scope="col"><span className="rp-sr">{t('admin.escalation.colActions', 'Actions')}</span></th>
            </tr></thead>
            <tbody>
              {rules.map((rule) => (
                <tr key={rule.id}>
                  <th scope="row">{texts.event(rule.event)}</th>
                  <td>{texts.after(rule)}</td>
                  <td>{texts.recipient(rule.recipient)}</td>
                  <td>{texts.channel(rule.channel)}</td>
                  <td>
                    <label className="nt-sw">
                      <input aria-label={t('admin.escalation.onFor', 'Rule is on: {{name}}', { name: texts.event(rule.event) })} checked={rule.enabled} className="admin-switch" onChange={() => onToggle(rule)} role="switch" type="checkbox" />
                    </label>
                  </td>
                  <td className="lr-end">
                    <button aria-label={t('admin.escalation.deleteRule', 'Delete rule: {{name}}', { name: texts.event(rule.event) })} className="lr-iconbtn" onClick={() => onRemove(rule)} type="button"><LineIcon name="trash" size={18} /></button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
