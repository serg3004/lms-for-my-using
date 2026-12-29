import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { completeBlockMessage } from '../../shared/checklistBlockMessage.js';
import { apiErrorText } from '../../shared/apiValidationMessage.js';
import { assignChecklist, startFreeChecklist } from '../../shared/api/checklists.js';
import type { ChecklistSignatureInput } from '../../shared/api/checklistSignature.js';
import { answerItem, clearAnswer, finishCheck, readInstance, readSheetInstances, signCheck, skipItem } from '../../shared/offline/checklistOffline.js';
import type { ChecklistInstanceSummary, ChecklistSummary } from '../../shared/api/types.js';

/** My unfinished check of the sheet, and whether an earlier one still waits for its review (until then no new one starts). */
async function myChecks(checklistId: string, userId: string) {
  const mine = (await readSheetInstances(checklistId)).filter((item) => item.userId === userId);
  const open = mine.find((item) => item.status === 'assigned' || item.status === 'in_progress') ?? null;
  return { open, waiting: !open && mine.some((item) => item.status === 'submitted') };
}

/** The check being run: it is created by the first answer, so only looking at a sheet leaves no record. */
export function useLiveCheck(checklist: ChecklistSummary, userId: string, onFinished: () => void) {
  const { t } = useTranslation();
  const [instance, setInstance] = useState<ChecklistInstanceSummary | null>(null);
  const [percent, setPercent] = useState<number | null>(null);
  // Busy until an unfinished check is looked up, so the first click cannot run ahead of it.
  const [busy, setBusy] = useState(true);
  const [waiting, setWaiting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let live = true;
    myChecks(checklist.id, userId).then((found) => { if (live) { setInstance(found.open); setWaiting(found.waiting); } }).catch(() => { /* the first answer reports it */ })
      .finally(() => { if (live) setBusy(false); });
    return () => { live = false; };
  }, [checklist.id, userId]);
  async function run(change: (instanceId: string) => Promise<ChecklistInstanceSummary>) {
    setBusy(true); setError(null); setPercent(null);
    try {
      let current = instance;
      if (!current) {
        // A check that has just been started comes without its answers: it is read back before it is shown.
        current = (await myChecks(checklist.id, userId)).open
          ?? await readInstance((await (checklist.accessMode === 'free' ? startFreeChecklist(checklist.id) : assignChecklist(checklist.id, userId))).id);
        setInstance(current);
      }
      setInstance(await change(current.id));
    } catch (cause) {
      setError(apiErrorText(cause, t('liveCheck.saveError')));
    } finally { setBusy(false); }
  }
  async function finish() {
    if (!instance) return;
    setBusy(true); setError(null);
    try {
      const done = await finishCheck(instance.id);
      setPercent(done.percentage ?? 0); setInstance(null); setWaiting(done.status === 'submitted'); onFinished();
    } catch (cause) {
      const message = cause instanceof Error ? cause.message : '';
      setError(message.startsWith('Required criteria') ? t('liveCheck.requiredLeft') : completeBlockMessage(message, t) ?? apiErrorText(cause, t('liveCheck.saveError')));
    } finally { setBusy(false); }
  }
  return {
    instance, percent, busy, waiting, error, finish,
    sign: async (input: ChecklistSignatureInput) => { await run((id) => signCheck(id, input)); },
    answer: (itemId: string, input: { checked?: boolean; scaleLevel?: number; numberValue?: number; comment?: string }) => void run((id) => answerItem(id, itemId, input)),
    clear: (itemId: string) => void run((id) => clearAnswer(id, itemId)),
    skip: (itemId: string) => void run((id) => skipItem(id, itemId)),
  };
}
