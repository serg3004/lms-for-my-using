import { useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import { LineIcon, type LineIconName } from './lineIcons.js';

/** Stage 27: the page tabs of the reference («Курсы / Аналитика»): links with a pill look. */
export function PageTabs({ items, label }: { items: readonly { href: string; label: string; current?: boolean }[]; label?: string }) {
  const { t } = useTranslation();
  return (
    <nav aria-label={label ?? t('common.lib.tabsLabel')} className="lib-tabs">
      {items.map((item) => (
        <a aria-current={item.current ? 'page' : undefined} href={item.href} key={item.href}>{item.label}</a>
      ))}
    </nav>
  );
}

export type ListView = 'cards' | 'table';

/** «Карточки / Таблица» switch; the choice is remembered per list in this browser. */
export function useListView(key: string, fallback: ListView = 'cards') {
  const storageKey = `lms.view.${key}`;
  const [view, setView] = useState<ListView>(() => {
    try { const stored = localStorage.getItem(storageKey); return stored === 'table' || stored === 'cards' ? stored : fallback; } catch { return fallback; }
  });
  function change(next: ListView) {
    setView(next);
    try { localStorage.setItem(storageKey, next); } catch { /* the choice just is not remembered */ }
  }
  return [view, change] as const;
}

export function ViewSwitch({ value, onChange, labels }: { value: ListView; onChange: (next: ListView) => void; /** Stage 28.3: the materials call the views «Плитки / Список». */ labels?: { cards: string; table: string } }) {
  const { t } = useTranslation();
  const options: { key: ListView; icon: LineIconName; label: string }[] = [
    { key: 'cards', icon: 'grid', label: labels?.cards ?? t('common.lib.cards') },
    { key: 'table', icon: 'list', label: labels?.table ?? t('common.lib.table') },
  ];
  return (
    <div aria-label={t('common.lib.view')} className="lib-switch" role="group">
      {options.map((option) => (
        <button aria-pressed={value === option.key} key={option.key} onClick={() => onChange(option.key)} type="button">
          <LineIcon name={option.icon} size={16} />
          <span>{option.label}</span>
        </button>
      ))}
    </div>
  );
}

/** The number cards of a list that also filter it (the selected one has an accent frame). */
export function KpiFilters<K extends string>({ items, value, onChange, label }: {
  items: readonly { key: K; value: number; label: string; hint?: ReactNode; /** Stage 28.5: a red number (overdue). */ bad?: boolean }[];
  value: K;
  onChange: (next: K) => void;
  label: string;
}) {
  return (
    <div aria-label={label} className="lib-kpis" role="group">
      {items.map((item) => (
        <button aria-pressed={value === item.key} className={item.bad ? 'lib-kpi lib-kpi--bad' : 'lib-kpi'} key={item.key} onClick={() => onChange(item.key)} type="button">
          <b>{item.value}</b>
          <span>{item.label}</span>
          {item.hint ? <small>{item.hint}</small> : null}
        </button>
      ))}
    </div>
  );
}
