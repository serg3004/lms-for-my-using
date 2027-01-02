import { useTranslation } from 'react-i18next';

import type { EscalationChannel, EscalationEvent, EscalationRecipient, EscalationRule } from '../../shared/api/escalation.js';

const EVENT_FALLBACK: Record<EscalationEvent, string> = { overdue: 'Assignment is overdue', missed: 'Checklist not done in time', viol: 'Critical violation in a check', cert: 'Certificate about to expire' };
const RECIPIENT_FALLBACK: Record<EscalationRecipient, string> = { head: 'Head of the department', admin: 'Administrator', user: 'The employee', deputy: 'Deputy' };
const CHANNEL_FALLBACK: Record<EscalationChannel, string> = { app: 'In the system', mail: 'By e-mail', tg: 'In Telegram' };
/** «overdue» and «cert» count days, «missed» and «viol» count minutes. */
const inDays = (event: EscalationEvent) => event === 'overdue' || event === 'cert';

export function useEscalationTexts() {
  const { t } = useTranslation();
  return {
    event: (event: EscalationEvent) => t(`admin.escalation.event.${event}`, EVENT_FALLBACK[event]),
    recipient: (recipient: EscalationRecipient) => t(`admin.escalation.recipient.${recipient}`, RECIPIENT_FALLBACK[recipient]),
    channel: (channel: EscalationChannel) => t(`admin.escalation.channel.${channel}`, CHANNEL_FALLBACK[channel]),
    after: (rule: Pick<EscalationRule, 'event' | 'delay'>) => {
      if (rule.delay === 0) return t('admin.escalation.after.now', 'at once');
      if (rule.event === 'cert') return t('admin.escalation.after.certDays', '{{count}} days before the date', { count: rule.delay });
      return inDays(rule.event) ? t('admin.escalation.after.days', '{{count}} days', { count: rule.delay }) : t('admin.escalation.after.minutes', '{{count}} minutes', { count: rule.delay });
    },
  };
}
