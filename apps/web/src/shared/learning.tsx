import { type ReactNode, useEffect, useState } from 'react';

import { LineIcon, type LineIconName } from './lineIcons.js';
import { type FeedbackTone, Toast } from './ui.js';

/*
 * Plan 28.3: the parts the five screens of «Обучение» share, as in the reference: a row of numbers with an icon, a search box,
 * a switch of two to five choices, a person with an avatar and a coloured status.
 */

export type Tone = 'info' | 'ok' | 'warn' | 'bad';

export function KpiRow({ items }: { items: readonly { key: string; icon: LineIconName; tone: Tone; value: ReactNode; label: string }[] }) {
  return (
    <div className="lr-kpis">
      {items.map((item) => (
        <div className={`lr-kpi lr-kpi--${item.tone}`} key={item.key}>
          <LineIcon name={item.icon} />
          <b>{item.value}</b>
          <small>{item.label}</small>
        </div>
      ))}
    </div>
  );
}

export function SearchBox({ value, onChange, placeholder, label }: { value: string; onChange: (value: string) => void; placeholder: string; label: string }) {
  return (
    <div className="lr-search">
      <LineIcon name="search" size={18} />
      <input aria-label={label} onChange={(event) => onChange(event.target.value)} placeholder={placeholder} type="search" value={value} />
    </div>
  );
}

/** A switch of views or filters: a tab bar, one tab chosen. */
export function Segmented<T extends string>({ label, value, options, onChange }: { label: string; value: T; options: readonly { value: T; label: ReactNode; icon?: LineIconName }[]; onChange: (value: T) => void }) {
  return (
    <div aria-label={label} className="lr-seg" role="tablist">
      {options.map((option) => (
        <button aria-selected={option.value === value} key={option.value} onClick={() => onChange(option.value)} role="tab" type="button">
          {option.icon ? <LineIcon name={option.icon} size={16} /> : null}
          {option.label}
        </button>
      ))}
    </div>
  );
}

const GRADIENTS = ['#4f46e5,#7c3aed', '#0369a1,#06b6d4', '#067647,#34d399', '#d97706,#f59e0b', '#be185d,#f472b6', '#6d28d9,#a78bfa', '#0f766e,#2dd4bf', '#b91c1c,#fb7185'];

export function gradientOf(key: string): string {
  let hash = 0;
  for (const char of key) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
  return `linear-gradient(135deg,${GRADIENTS[hash % GRADIENTS.length]})`;
}

export function PersonCell({ id, name, sub }: { id: string; name: string; sub?: ReactNode }) {
  const initials = name.split(/\s+/).map((part) => part[0] ?? '').slice(0, 2).join('').toUpperCase();
  return (
    <div className="lr-person">
      <span aria-hidden="true" className="lr-avatar" style={{ background: gradientOf(id) }}>{initials}</span>
      <div><b>{name}</b>{sub ? <small>{sub}</small> : null}</div>
    </div>
  );
}

export function StatusBadge({ tone, children }: { tone?: Tone | 'mute'; children: ReactNode }) {
  return <span className={`lr-badge${tone ? ` lr-badge--${tone}` : ''}`}>{children}</span>;
}

/** A short message at the bottom of the screen that goes away by itself (the reference «toast»). */
export function useToast() {
  const [toast, setToast] = useState<{ text: string; tone: FeedbackTone } | null>(null);
  useEffect(() => {
    if (!toast) return undefined;
    const timer = setTimeout(() => setToast(null), 4000);
    return () => clearTimeout(timer);
  }, [toast]);
  const show = (text: string, tone: FeedbackTone = 'success') => setToast({ text, tone });
  return { show, node: toast ? <Toast tone={toast.tone}>{toast.text}</Toast> : null };
}
