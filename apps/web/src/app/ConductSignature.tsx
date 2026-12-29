import { SignatureBlock } from '../shared/SignatureBlock.js';
import { signChecklistInstance } from '../shared/api/checklistSignature.js';
import type { ChecklistInstanceSummary } from '../shared/api/types.js';

/** Plan 28.11 (9): the sheet asks for the signature of the checked person and has none yet. */
export const needsSignature = (instance: ChecklistInstanceSummary) => instance.checklist?.signatureRequired === true && !instance.signature;

/** On the last step of a session the observer hands the screen over to be signed. */
export function ConductSignature({ instance, editable, disabled, onSigned }: { instance: ChecklistInstanceSummary; editable: boolean; disabled: boolean; onSigned: (updated: ChecklistInstanceSummary) => void }) {
  if (instance.checklist?.signatureRequired !== true && !instance.signature) return null;
  return <SignatureBlock signature={instance.signature} signerName={instance.signerName} signedAt={instance.signedAt} disabled={disabled}
    onSign={editable ? async (input) => onSigned(await signChecklistInstance(instance.id, input)) : undefined} />;
}
