import type { CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';

import type { FillState } from './fillState.js';

const MARK: Record<FillState, { sign: string; background: string; color: string }> = {
  open: { sign: '', background: 'var(--color-surface-muted)', color: 'var(--color-text-muted)' },
  done: { sign: '✓', background: 'var(--color-success-soft)', color: 'var(--color-success)' },
  failed: { sign: '!', background: 'var(--color-danger-soft)', color: 'var(--color-danger-text)' },
};

const pill: CSSProperties = { display: 'inline-block', marginInlineStart: 8, padding: '1px 8px', borderRadius: 999, background: 'var(--color-surface-muted)', color: 'var(--color-text-muted)', fontSize: 12, fontWeight: 600, verticalAlign: 'middle' };

/** The title of a criterion on the filling screen: a mark of its state, the text and whether it must be answered. */
export function FillHeading({ label, required, state }: { label: string; required: boolean; state: FillState }) {
  const { t } = useTranslation();
  const mark = MARK[state];
  return <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start', marginBottom: 10, minWidth: 0 }}>
    <span aria-hidden="true" style={{ flex: 'none', display: 'grid', placeItems: 'center', width: 26, height: 26, borderRadius: 999, background: mark.background, color: mark.color, fontWeight: 800 }}>{mark.sign}</span>
    <p style={{ margin: 0, minWidth: 0, fontWeight: 700, color: 'var(--color-text)', lineHeight: 1.4, overflowWrap: 'anywhere' }}>
      {label}{' '}<span style={pill}>{required ? t('checklists.requiredItem', 'Required') : t('checklists.optionalItem', 'Optional')}</span>
    </p>
  </div>;
}

/** The name of a section, before its first criterion on the screen. */
export function FillSection({ title }: { title: string }) {
  return <h2 style={{ flexBasis: '100%', margin: '12px 0 0', fontSize: 16, color: 'var(--color-text)' }}>{title}</h2>;
}
