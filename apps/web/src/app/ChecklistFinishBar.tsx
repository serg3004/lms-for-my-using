import { useState } from 'react';
import type { TFunction } from 'i18next';
import { Button } from '../shared/ui.js';
import { ConfirmDialog } from '../shared/ConfirmDialog.js';
import { SignatureBlock } from '../shared/SignatureBlock.js';
import type { ChecklistInstanceSummary } from '../shared/api/types.js';

type Props = {
  /** The sheet goes to an instructor instead of being completed. */
  requiresReview: boolean;
  /** The required criteria that still block finishing; only their number is shown (PR 449). */
  missing: string[];
  onFinish: () => Promise<void>;
  /** Plan 28.11 (9): the sheet asks for a signature and has none yet. */
  unsigned?: boolean;
  t: TFunction;
};

/**
 * PR 406б: the explicit end of a self-filled sheet. The button is available when every required
 * criterion is answered; otherwise it is disabled and one line says how many are left. Finishing asks
 * for confirmation because answers cannot be changed afterwards.
 */
export function ChecklistFinishBar({ requiresReview, missing, onFinish, unsigned = false, t }: Props) {
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const label = requiresReview ? t('checklists.sendForReview', 'Send for review') : t('checklists.finishCheck', 'Finish the check');
  const blocked = missing.length > 0 || unsigned;
  async function confirm() {
    setBusy(true);
    try {
      await onFinish();
    } finally {
      setBusy(false);
      setConfirming(false);
    }
  }
  return (
    <div style={{ marginTop: 20 }}>
      {missing.length > 0 && (
        <p id="finish-missing" role="status" style={{ fontSize: 13, fontWeight: 600, margin: '0 0 8px' }}>
          {t('checklists.finishRemaining', 'Left to answer: {{count}}', { count: missing.length })}
        </p>
      )}
      {missing.length === 0 && unsigned && <p id="finish-missing" role="status" style={{ fontSize: 13, fontWeight: 600, margin: '0 0 8px' }}>{t('checklists.sign.needed')}</p>}
      <Button type="button" disabled={blocked} aria-describedby={blocked ? 'finish-missing' : undefined} style={{ minHeight: 44 }} onClick={() => setConfirming(true)}>{label}</Button>
      <ConfirmDialog
        open={confirming}
        title={label}
        message={<p>{requiresReview
          ? t('checklists.finishConfirmReview', 'The answers will go to your instructor and cannot be changed afterwards.')
          : t('checklists.finishConfirm', 'After finishing, the answers cannot be changed.')}</p>}
        confirmLabel={label}
        cancelLabel={t('checklists.finishCancel', 'Cancel')}
        busy={busy}
        onConfirm={() => void confirm()}
        onCancel={() => setConfirming(false)}
      />
    </div>
  );
}

/** The end of a filled sheet: the signature it asks for, then the finish button. A finished one shows what was signed. */
export function ChecklistFinishBlock({ instance, editable, sign, onSigned, ...bar }: Omit<Props, 'requiresReview' | 'unsigned'> & {
  instance: ChecklistInstanceSummary;
  editable: boolean;
  sign?: (instanceId: string, input: { signature: string; signerName: string }) => Promise<unknown>;
  onSigned: () => Promise<void>;
}) {
  const required = instance.checklist?.signatureRequired === true;
  return <>
    <SignatureBlock signature={instance.signature} signerName={instance.signerName} signedAt={instance.signedAt}
      onSign={editable && required && sign ? async (input) => { await sign(instance.id, input); await onSigned(); } : undefined} />
    {editable && <ChecklistFinishBar {...bar} requiresReview={instance.checklist?.requiresReview === true} unsigned={required && !instance.signature} />}
  </>;
}
