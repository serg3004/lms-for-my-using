import { useTranslation } from 'react-i18next';

import { LineIcon, type LineIconName } from '../lineIcons.js';
import { Button } from '../ui.js';
import { WindowFrame } from '../windowFrame.js';

/** «Hotkeys»: the four shortcuts of the reference. */
export function KeysDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const rows: Array<[string, string]> = [['Ctrl K', t('shell.keys.search')], ['?', t('shell.keys.help')], ['Esc', t('shell.keys.close')], ['Tab', t('shell.keys.tab')]];
  return (
    <WindowFrame footer={<Button onClick={onClose}>{t('shell.keys.ok')}</Button>} onClose={onClose} open={open} title={t('shell.keys.title')}>
      <dl className="shell-keys">
        {rows.map(([key, text]) => <div key={key}><dt><kbd>{key}</kbd></dt><dd>{text}</dd></div>)}
      </dl>
    </WindowFrame>
  );
}

type TourStep = { title: string; text: string };

/** The picture of each step: sections on the left, search, the other account, the helper. */
const TOUR_ICONS: readonly LineIconName[] = ['grid', 'search', 'users', 'gear'];

/** «Tour of the platform»: four short steps, as in the reference. */
export function TourDialog({ open, step, onStep, onClose }: { open: boolean; step: number; onStep: (next: number) => void; onClose: () => void }) {
  const { t } = useTranslation();
  const steps = t('shell.tour.steps', { returnObjects: true }) as TourStep[];
  const index = Math.min(step, steps.length - 1);
  const current = steps[index];
  const last = step >= steps.length - 1;
  return (
    <WindowFrame
      footer={(
        <>
          <Button onClick={onClose} variant="secondary">{t('shell.tour.skip')}</Button>
          {step > 0 ? <Button onClick={() => onStep(step - 1)} variant="secondary">{t('shell.tour.back')}</Button> : null}
          <Button onClick={() => (last ? onClose() : onStep(step + 1))}>{last ? t('shell.tour.finish') : t('shell.tour.next')}</Button>
        </>
      )}
      onClose={onClose}
      open={open}
      title={t('shell.tour.title', { n: index + 1, total: steps.length })}
    >
      <div className="shell-tour">
        <span aria-hidden="true" className="shell-tour__icon"><LineIcon name={TOUR_ICONS[index] ?? 'grid'} size={30} /></span>
        <h3>{current?.title}</h3>
        <p>{current?.text}</p>
      </div>
    </WindowFrame>
  );
}
