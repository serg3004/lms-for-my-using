import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { Button, Dialog } from '../ui.js';

/** «Hotkeys»: the four shortcuts of the reference. */
export function KeysDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const titleId = useId();
  const rows: Array<[string, string]> = [['Ctrl K', t('shell.keys.search')], ['?', t('shell.keys.help')], ['Esc', t('shell.keys.close')], ['Tab', t('shell.keys.tab')]];
  return (
    <Dialog className="shell-dialog" labelledBy={titleId} onClose={onClose} open={open}>
      <header className="shell-dialog__head"><h2 id={titleId}>{t('shell.keys.title')}</h2></header>
      <dl className="shell-keys">
        {rows.map(([key, text]) => <div key={key}><dt><kbd>{key}</kbd></dt><dd>{text}</dd></div>)}
      </dl>
      <footer className="shell-dialog__foot"><Button onClick={onClose} variant="secondary">{t('shell.search.close')}</Button></footer>
    </Dialog>
  );
}

type TourStep = { title: string; text: string };

/** «Tour of the platform»: four short steps, as in the reference. */
export function TourDialog({ open, step, onStep, onClose }: { open: boolean; step: number; onStep: (next: number) => void; onClose: () => void }) {
  const { t } = useTranslation();
  const titleId = useId();
  const steps = t('shell.tour.steps', { returnObjects: true }) as TourStep[];
  const current = steps[Math.min(step, steps.length - 1)];
  const last = step >= steps.length - 1;
  return (
    <Dialog className="shell-dialog" labelledBy={titleId} onClose={onClose} open={open}>
      <header className="shell-dialog__head">
        <small>{t('shell.tour.step', { n: step + 1, total: steps.length })}</small>
        <h2 id={titleId}>{current?.title}</h2>
      </header>
      <p className="shell-dialog__text">{current?.text}</p>
      <footer className="shell-dialog__foot">
        <Button onClick={onClose} variant="ghost">{t('shell.tour.skip')}</Button>
        {step > 0 ? <Button onClick={() => onStep(step - 1)} variant="secondary">{t('shell.tour.back')}</Button> : null}
        <Button onClick={() => (last ? onClose() : onStep(step + 1))}>{last ? t('shell.tour.finish') : t('shell.tour.next')}</Button>
      </footer>
    </Dialog>
  );
}
