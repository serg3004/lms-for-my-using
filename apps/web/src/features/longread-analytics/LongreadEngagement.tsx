import { useTranslation } from 'react-i18next';

import type { LongreadAnalytics } from '../../shared/api/longreads.js';

type Engagement = LongreadAnalytics['engagement'];
type Bar = { key: string; label: string; value: number; text: string };

/** PR 641: horizontal bars as in the mockup; the track is decoration, the number beside it carries the value. */
function Bars({ rows, empty }: { rows: Bar[]; empty: string }) {
  if (rows.length === 0) return <p className="lr-hint">{empty}</p>;
  const biggest = Math.max(...rows.map((row) => row.value), 1);
  return <ul className="lr-bars">{rows.map((row) => <li key={row.key}>
    <span className="l" title={row.label}>{row.label}</span>
    <span className="t" aria-hidden="true"><i style={{ inlineSize: `${Math.max(2, Math.round((row.value / biggest) * 100))}%` }} /></span>
    <span className="v">{row.text}</span>
  </li>)}</ul>;
}

const events = ['opened', 'clicked', 'flipped', 'marker', 'step', 'animation'] as const;

/** «Где задерживаются» (active minutes by chapter) and «Что открывают» (interactions of all blocks, summed by kind). */
export function LongreadDelays({ engagement }: { engagement: Engagement }) {
  const { t, i18n } = useTranslation();
  const number = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 });
  const empty = t('longreadEngagement.noData');
  const time: Bar[] = engagement.time.filter((row) => row.seconds).slice(0, 8).map((row) => ({ key: row.anchor, label: row.title, value: row.seconds, text: number.format(row.seconds / 60) }));
  const opens: Bar[] = events.map((event) => ({ key: event, label: t(`longreadEngagement.${event}`), value: engagement.blocks.filter((row) => row.interactive).reduce((sum, row) => sum + row[event], 0), text: '' }))
    .filter((row) => row.value > 0).sort((a, b) => b.value - a.value).map((row) => ({ ...row, text: number.format(row.value) }));
  return <>
    <h3>{t('longreadEngagement.time')}</h3>
    <p className="lr-hint">{t('longreadEngagement.minutes')}</p>
    <Bars rows={time} empty={empty} />
    <h3>{t('longreadEngagement.opens')}</h3>
    <Bars rows={opens} empty={empty} />
  </>;
}

/** «Где бросают»: the last block of unfinished sessions. */
export function LongreadExits({ engagement }: { engagement: Engagement }) {
  const { t, i18n } = useTranslation();
  const number = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 });
  const rows: Bar[] = engagement.blocks.filter((row) => row.left).sort((a, b) => b.left - a.left).slice(0, 8)
    .map((row) => ({ key: row.id, label: row.block || `${row.chapter}: ${t('longreadEngagement.blockNumber', { number: row.number })}`, value: row.left, text: number.format(row.left) }));
  return <>
    <h3>{t('longreadEngagement.exits')}</h3>
    <p className="lr-hint">{t('longreadEngagement.leaveWindow')}</p>
    <Bars rows={rows} empty={t('longreadEngagement.noData')} />
  </>;
}
