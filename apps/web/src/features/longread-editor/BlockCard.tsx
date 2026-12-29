import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { BLOCK_BACKGROUNDS, type LongreadBlockSettings } from '@lms/shared/longread-theme';

const ICONS = {
  up: 'M12 19V5M6 11l6-6 6 6',
  down: 'M12 5v14M6 13l6 6 6-6',
  copy: 'M9 9h11v11H9zM5 15H4V4h11v1',
  remove: 'M6 6l12 12M18 6L6 18',
};

type Props = {
  blockKey: string;
  /** «3. Heading»: what the block is and where it stands. */
  number: number;
  name: string;
  handle: ReactNode;
  selected: boolean;
  expanded: boolean;
  first: boolean;
  last: boolean;
  canCopy: boolean;
  onSelect: () => void;
  onMove: (delta: number) => void;
  onCopy: () => void;
  onRemove: () => void;
  /** Marks beside the name: hidden, comments. */
  badges: ReactNode;
  /** The rest of the actions. */
  menu: ReactNode;
};

/** The toolbar of a block card: drag it, choose it, move, copy or delete it in one click. */
export function BlockToolbar(props: Props) {
  const { t } = useTranslation();
  const { name } = props;
  const button = (icon: keyof typeof ICONS, label: string, click: () => void, disabled = false) =>
    <button type="button" className="lr-tool" aria-label={label} title={label} disabled={disabled} onClick={click}>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d={ICONS[icon]} /></svg>
    </button>;
  return <>
    <span className="lr-tag">{props.handle}
      <button className="lr-block-label" type="button" id={`lr-select-${props.blockKey}`} aria-pressed={props.selected}
        aria-expanded={props.expanded} aria-controls="lr-block-settings" onClick={props.onSelect}>{props.number}. {name}</button>
    </span>
    {props.badges}
    <span className="lr-tool-row">
      {button('up', t('longreadCanvas.moveUp', { name }), () => props.onMove(-1), props.first)}
      {button('down', t('longreadCanvas.moveDown', { name }), () => props.onMove(1), props.last)}
      {button('copy', t('longreadCanvas.copyBlock', { name }), props.onCopy, !props.canCopy)}
      {button('remove', t('longreadCanvas.removeBlock', { name }), props.onRemove)}
      {props.menu}
    </span>
  </>;
}

/** The colour of a block in one click; the rest of its look is folded below. */
export function BackgroundChoice({ value = {}, hidden, onChange }: { value?: LongreadBlockSettings; hidden: boolean; onChange: (value: LongreadBlockSettings) => void }) {
  const { t } = useTranslation();
  if (hidden) return null;
  return <div className="lr-swatches" role="group" aria-label={t('longreadPanel.blockColor')}>
    {[undefined, ...BLOCK_BACKGROUNDS].map((option) => <button key={option ?? 'none'} type="button" data-tone={option ?? 'none'}
      aria-pressed={value.background === option} onClick={() => onChange({ ...value, background: option })}>
      {t(`longreadPanel.colors.${option ?? 'none'}`)}
    </button>)}
  </div>;
}
