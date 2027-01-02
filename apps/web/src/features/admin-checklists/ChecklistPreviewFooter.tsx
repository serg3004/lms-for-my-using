import type { RefObject } from 'react';
import type { TFunction } from 'i18next';

import { checklistResultText } from '../../shared/checklistResultText.js';
import type { ChecklistScoringMode } from '../../shared/api/types.js';
import { RichText } from '../../shared/RichText.js';
import { Button } from '../../shared/ui.js';
import type { usePreviewSheet } from './usePreviewSheet.js';

type Sheet = ReturnType<typeof usePreviewSheet>;

/** Moves to the first unfilled place and puts the keyboard focus there. */
function goTo(target: Element | null | undefined) {
  if (!target) return;
  target.scrollIntoView({ block: 'center' });
  (target.querySelector<HTMLElement>('input, textarea, select, button') ?? (target as HTMLElement)).focus({ preventScroll: true });
}

type Places = { context: () => void; criterion: (id: string) => void; feedback: () => void };

/** What still keeps the sheet from being finished; every line leads to its place. */
function MissingList({ sheet, goToMissing, t }: { sheet: Sheet; goToMissing: Places; t: TFunction }) {
  const { missingContext, unfinished, feedbackMissing } = sheet;
  return (
    <ul style={{ margin: '4px 0 0', paddingLeft: 18 }}>
      {missingContext.length > 0 && <li><button type="button" className="ds-button ds-button--ghost ds-button--sm" onClick={goToMissing.context}>{t('checklistPreview.missingContext', 'General information: {{count}} required', { count: missingContext.length })}</button></li>}
      {unfinished.slice(0, 5).map((item) => <li key={item.id}><button type="button" className="ds-button ds-button--ghost ds-button--sm" onClick={() => goToMissing.criterion(item.id)}><RichText value={item.text} /></button></li>)}
      {unfinished.length > 5 && <li>{t('checklistPreview.missingMore', 'and {{count}} more criteria', { count: unfinished.length - 5 })}</li>}
      {feedbackMissing && <li><button type="button" className="ds-button ds-button--ghost ds-button--sm" onClick={goToMissing.feedback}>{t('checklistSessions.conduct.feedbackTitle', 'Structured feedback')}</button></li>}
    </ul>
  );
}

type Props = {
  dialog: RefObject<HTMLDialogElement | null>; titleId: string; sheet: Sheet;
  scoringMode: ChecklistScoringMode; showPoints: boolean; onClose: () => void; t: TFunction;
};

/** "Finish" answers like the employee's sheet does: the result, or the list of what is missing. Nothing is saved. */
export function PreviewFooter({ dialog, titleId, sheet, scoringMode, showPoints, onClose, t }: Props) {
  const place = (part: 'info' | 'feedback') => goTo(dialog.current?.querySelector(`[id="${titleId}-${part}"]`));
  const criterionElement = (id: string) => [...(dialog.current?.querySelectorAll('[data-criterion]') ?? [])].find((node) => (node as HTMLElement).dataset.criterion === id);
  const goToMissing: Places = { context: () => place('info'), criterion: (id) => goTo(criterionElement(id)), feedback: () => place('feedback') };
  function finish() {
    sheet.setFinished(true);
    // The list renders after this update; the first unfilled place is the same one the list starts with.
    requestAnimationFrame(() => {
      if (sheet.missingContext[0]) goToMissing.context();
      else if (sheet.unfinished[0]) goToMissing.criterion(sheet.unfinished[0].id);
      else if (sheet.feedbackMissing) goToMissing.feedback();
      else dialog.current?.querySelector('[data-testid="preview-finish-result"]')?.scrollIntoView({ block: 'center' });
    });
  }
  return (
    <footer>
      {sheet.finished && (sheet.complete ? (
        <div role="status" data-testid="preview-finish-result" className={sheet.result.passed ? 'admin-preview-result admin-preview-result--pass' : 'admin-preview-result'}>
          <span>{t('checklistPreview.finished', 'Sheet completed')}</span>
          {scoringMode === 'none' ? (
            <strong>{t('checklists.finishedNoPoints', 'Completed')}</strong>
          ) : (
            <>
              <span>{sheet.result.passed ? t('checklists.resultPassed', 'Passed') : t('checklists.resultNotPassed', 'Not passed')}</span>
              <strong>{checklistResultText(sheet.result, showPoints, t)}</strong>
            </>
          )}
        </div>
      ) : (
        <div role="alert" data-testid="preview-finish-missing" className="admin-preview-result">
          <strong>{t('checklistPreview.cannotFinish', 'The sheet cannot be completed yet')}</strong>
          <MissingList goToMissing={goToMissing} sheet={sheet} t={t} />
          <p className="admin-form__hint" style={{ margin: '4px 0 0' }}>{t('checklistSessions.conduct.incompleteHint', 'All required criteria must be answered before completing.')}</p>
        </div>
      ))}
      {sheet.finished && sheet.complete && scoringMode !== 'none' && <p className="admin-form__hint">{t('checklistPreview.scoreHint', 'The percentage is calculated from answered criteria. Skipped criteria are excluded.')}</p>}
      {sheet.finished && <p className="admin-form__hint">{t('checklistPreview.simulation', 'Simulation: nothing was saved or sent.')}</p>}
      <div className="admin-form__actions">
        <Button type="button" onClick={finish}>{t('checklistPreview.finish', 'Finish')}</Button>
        <Button type="button" variant="secondary" onClick={sheet.reset}>{t('admin.checklists.previewReset', 'Reset')}</Button>
        <Button type="button" variant="secondary" onClick={onClose}>{t('admin.checklists.close', 'Close')}</Button>
      </div>
    </footer>
  );
}
