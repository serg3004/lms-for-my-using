import { useEffect, useId, useRef, type KeyboardEvent, type RefObject } from 'react';
import type { TFunction } from 'i18next';
import type { Appearance } from '@lms/shared/checklist-appearance';
import type { FeedbackLayout } from '@lms/shared/checklist-feedback';

import type { ChecklistItemGroup, ChecklistItemSummary, ChecklistPhotoSummary, ChecklistScaleLevel, ChecklistScoringMode, ContextField } from '../../shared/api/types.js';
import { PreviewDeviceSwitch, usePreviewDevice } from '../../shared/PreviewDeviceSwitch.js';
import { StudioModeBar } from '../studio/StudioFrame.js';
import { PreviewFooter } from './ChecklistPreviewFooter.js';
import { PreviewBody, PreviewHeader } from './ChecklistPreviewSheet.js';
import { usePreviewSheet } from './usePreviewSheet.js';

export type PreviewProps = {
  title: string; description: string; items: ChecklistItemSummary[]; groups: ChecklistItemGroup[];
  // PR 421: the sheet's extra pictures, shown under the description like the employee sees them.
  checklistId?: string; photos?: ChecklistPhotoSummary[];
  contextFields: ContextField[]; scoringMode: ChecklistScoringMode; scaleLevels: ChecklistScaleLevel[];
  showPointsToLearner?: boolean; showNumbering?: boolean; showSheetPhotos?: boolean; passThreshold: number; feedbackEnabled: boolean; feedbackRequired: boolean; allowSkipAll: boolean;
  feedbackLayout?: FeedbackLayout | null;
  // PR 422: the look of the sheet blocks, as the employee sees it.
  appearance?: Appearance | null;
  cameraOnly: boolean; onClose: () => void; t: TFunction;
};

/** PR 447: the gap between sheet blocks is a wrapper's own, so it exists whether or not the author styled the block. */
/** The window is modal while it is shown: the page behind does not scroll and gets the focus back afterwards. */
function useModalDialog(dialog: RefObject<HTMLDialogElement | null>, closeButton: RefObject<HTMLButtonElement | null>) {
  useEffect(() => {
    const returnFocus = document.activeElement as HTMLElement | null;
    const element = dialog.current;
    const overflow = document.body.style.overflow;
    element?.showModal();
    closeButton.current?.focus();
    document.body.style.overflow = 'hidden';
    return () => {
      element?.close();
      document.body.style.overflow = overflow;
      returnFocus?.focus();
    };
  }, [dialog, closeButton]);
}

/**
 * Keep Tab inside the page, including the forward boundary where native
 * dialogs may otherwise move focus to browser chrome for one keystroke.
 */
function keepTabInside(event: KeyboardEvent<HTMLDialogElement>) {
  if (event.key !== 'Tab') return;
  const buttons = event.currentTarget.querySelectorAll<HTMLButtonElement>('button');
  const first = buttons[0]; const last = buttons[buttons.length - 1];
  if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
}

/** Local draft only: this component never loads a session or invokes a mutation/upload. */
export function ChecklistPreviewDialog(props: PreviewProps) {
  const { scoringMode, onClose, t } = props;
  const dialog = useRef<HTMLDialogElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  // PR 458: the sheet is shown in a frame of the width of the chosen device.
  const { device, choose, fits, canSwitch } = usePreviewDevice();
  const titleId = useId();
  const hintId = useId();
  const sheet = usePreviewSheet(props);
  useModalDialog(dialog, closeButton);
  return (
    <dialog className="admin-preview-overlay" ref={dialog} aria-labelledby={titleId} aria-describedby={hintId}
      onCancel={(event) => { event.preventDefault(); onClose(); }} onKeyDown={keepTabInside}>
      <StudioModeBar kind="checklist" onEdit={onClose} />{canSwitch && <PreviewDeviceSwitch device={device} fits={fits} onChoose={choose} t={t} />}
      <div className="admin-preview-frame" data-device={device} data-testid="preview-frame">
      <div className="admin-preview-panel">
        <PreviewHeader props={props} titleId={titleId} hintId={hintId} closeButton={closeButton} />
        <PreviewBody props={props} titleId={titleId} sheet={sheet} />
        <PreviewFooter dialog={dialog} titleId={titleId} sheet={sheet} scoringMode={scoringMode} showPoints={props.showPointsToLearner === true} onClose={onClose} t={t} />
      </div>
      </div>
    </dialog>
  );
}
