import { useTranslation } from 'react-i18next';
import { Button } from '../../shared/ui.js';
import { BankEditor, BankEntries, BankToolbar } from './QuestionBankViews.js';
import { useQuestionBank } from './useQuestionBank.js';

export function AssessmentQuestionBank({ assessmentId, disabled, selectedId, changed, open: controlledOpen, onOpenChange }: {
  assessmentId: string;
  disabled: boolean;
  selectedId?: string;
  /** PR 584: when the editor owns the state, its "+ From the bank" item opens the bank and this component draws no toggle of its own. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  changed: () => void;
}) {
  const { t } = useTranslation();
  const label = (key: string) => t(`questionBank.${key}`);
  const state = useQuestionBank({ disabled, selectedId, open: controlledOpen, onOpenChange, changed });
  const { open, setOpen, controlled, rowErrors, error } = state;
  const actions = { state, label, assessmentId, disabled, changed };

  return <section className="admin-form">
    {!controlled && <Button type="button" aria-expanded={open} onClick={() => setOpen(!open)}>{label('title')}</Button>}
    {open && <>
      <BankToolbar {...actions} />
      {rowErrors.length > 0 && <p role="alert">{label('rowErrors')} {rowErrors.join(', ')}</p>}
      {error && <p role="alert">{label('error')}</p>}
      <BankEntries {...actions} />
      <BankEditor disabled={disabled} label={label} state={state} />
    </>}
  </section>;
}
