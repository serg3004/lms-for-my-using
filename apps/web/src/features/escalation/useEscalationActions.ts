import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { deleteEscalationRule, runEscalation, updateEscalationRule, type EscalationRule } from '../../shared/api/escalation.js';
import type { useAsyncData } from '../../shared/useAsyncData.js';
import { useSaveThenRefresh } from '../../shared/useSaveThenRefresh.js';

type Rules = ReturnType<typeof useAsyncData<EscalationRule[]>>;

/** Switching, deleting and «Check now», with the note that says how it went. */
export function useEscalationActions(rules: Rules, log: { refresh: () => Promise<unknown> }) {
  const { t } = useTranslation();
  const [removing, setRemoving] = useState<EscalationRule | null>(null);
  const [running, setRunning] = useState(false);
  const [notice, setNotice] = useState<{ tone: 'ok' | 'error'; text: string } | null>(null);
  const saveSwitch = useSaveThenRefresh(rules.refresh);

  async function toggle(rule: EscalationRule) {
    rules.mutate((items) => items.map((item) => (item.id === rule.id ? { ...item, enabled: !rule.enabled } : item)));
    await saveSwitch(() => updateEscalationRule(rule.id, { enabled: !rule.enabled }), () => setNotice({ tone: 'error', text: t('admin.escalation.saveError', 'Unable to save the rule.') }));
  }

  async function remove() {
    if (!removing) return;
    try {
      await deleteEscalationRule(removing.id);
      setRemoving(null);
      await rules.refresh();
    } catch {
      setRemoving(null);
      setNotice({ tone: 'error', text: t('admin.escalation.deleteError', 'Unable to delete the rule.') });
    }
  }

  async function check() {
    setRunning(true);
    setNotice(null);
    try {
      const result = await runEscalation();
      const text = result.checked === 0
        ? t('admin.escalation.ranNothing', 'Nothing to send: no case matches the switched-on rules.')
        : result.sent + result.skipped + result.failed === 0
          ? t('admin.escalation.ranAlready', 'Everything found was already sent earlier.')
          : t('admin.escalation.ranDone', 'Checked: {{checked}}. Sent: {{sent}}, skipped: {{skipped}}, not delivered: {{failed}}.', result);
      setNotice({ tone: 'ok', text });
      await log.refresh();
    } catch {
      setNotice({ tone: 'error', text: t('admin.escalation.runError', 'Unable to run the check.') });
    } finally {
      setRunning(false);
    }
  }

  return { removing, setRemoving, running, notice, toggle, remove, check };
}
