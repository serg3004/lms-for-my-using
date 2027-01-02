import { useId, useState, type FormEvent } from 'react';
import { useTranslation } from 'react-i18next';

import {
  createEscalationRule,
  ESCALATION_CHANNELS,
  ESCALATION_EVENTS,
  ESCALATION_RECIPIENTS,
  type EscalationChannel,
  type EscalationEvent,
  type EscalationRecipient,
} from '../../shared/api/escalation.js';
import { Button } from '../../shared/ui.js';
import { WindowFrame } from '../../shared/windowFrame.js';
import { useEscalationTexts } from './useEscalationTexts.js';

type Draft = { event: EscalationEvent; delay: string; recipient: EscalationRecipient; channel: EscalationChannel };

function RuleFields({ value, onChange }: { value: Draft; onChange: (changes: Partial<Draft>) => void }) {
  const { t } = useTranslation();
  const texts = useEscalationTexts();
  return (
    <>
      <label className="ds-lbl">
        <span>{t('admin.escalation.fieldEvent', 'Event')}</span>
        <select className="lr-input" onChange={(changed) => onChange({ event: changed.target.value as EscalationEvent })} value={value.event}>
          {ESCALATION_EVENTS.map((item) => <option key={item} value={item}>{texts.event(item)}</option>)}
        </select>
      </label>
      <label className="ds-lbl">
        <span>{t('admin.escalation.fieldDelay', 'After (minutes or days, by the event)')}</span>
        <input className="lr-input" inputMode="numeric" max={525_600} min={0} onChange={(changed) => onChange({ delay: changed.target.value })} title={t('admin.escalation.delayHint', '0 means at once.')} type="number" value={value.delay} />
      </label>
      <label className="ds-lbl">
        <span>{t('admin.escalation.fieldTo', 'To')}</span>
        <select className="lr-input" onChange={(changed) => onChange({ recipient: changed.target.value as EscalationRecipient })} value={value.recipient}>
          {ESCALATION_RECIPIENTS.map((item) => <option key={item} value={item}>{texts.recipient(item)}</option>)}
        </select>
      </label>
      <label className="ds-lbl">
        <span>{t('admin.escalation.fieldHow', 'How')}</span>
        <select className="lr-input" onChange={(changed) => onChange({ channel: changed.target.value as EscalationChannel })} value={value.channel}>
          {ESCALATION_CHANNELS.map((item) => <option key={item} value={item}>{texts.channel(item)}</option>)}
        </select>
      </label>
    </>
  );
}

export function NewRuleDialog({ onClose, onCreated }: { onClose: () => void; onCreated: () => void }) {
  const { t } = useTranslation();
  const id = useId();
  const [draft, setDraft] = useState<Draft>({ event: 'overdue', delay: '3', recipient: 'head', channel: 'app' });
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(submitEvent: FormEvent) {
    submitEvent.preventDefault();
    if (busy) return;
    const value = Number(draft.delay);
    if (!Number.isInteger(value) || value < 0 || value > 525_600) {
      setError(t('admin.escalation.delayError', 'Enter a whole number from 0.'));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await createEscalationRule({ event: draft.event, delay: value, recipient: draft.recipient, channel: draft.channel });
      onCreated();
    } catch {
      setError(t('admin.escalation.createError', 'Unable to create the rule. Try again.'));
    } finally {
      setBusy(false);
    }
  }

  const footer = (
    <>
      <Button onClick={onClose} type="button" variant="secondary">{t('common.cancel', 'Cancel')}</Button>
      <Button aria-busy={busy || undefined} disabled={busy} form={id} type="submit">{t('admin.escalation.create', 'Create')}</Button>
    </>
  );

  return (
    <WindowFrame footer={footer} onClose={onClose} open title={t('admin.escalation.newTitle', 'New escalation rule')}>
      <form id={id} noValidate onSubmit={(formEvent) => void submit(formEvent)}>
        <RuleFields onChange={(changes) => setDraft((current) => ({ ...current, ...changes }))} value={draft} />
        {error ? <p className="rp-note rp-note--error" role="alert">{error}</p> : null}
      </form>
    </WindowFrame>
  );
}
