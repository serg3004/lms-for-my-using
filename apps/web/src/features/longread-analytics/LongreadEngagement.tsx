import { useTranslation } from 'react-i18next';

import type { LongreadAnalytics } from '../../shared/api/longreads.js';
import { DataTable, type Column } from '../../shared/ui.js';

type Engagement = LongreadAnalytics['engagement'];
type Block = Engagement['blocks'][number];

export function LongreadEngagement({ engagement }: { engagement: Engagement }) {
  const { t, i18n } = useTranslation();
  const number = new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 });
  const chapter = t('longreadAnalytics.colChapter');
  const block = t('longreadEngagement.block');
  const time = t('longreadEngagement.time');
  const opens = t('longreadEngagement.opens');
  const exits = t('longreadEngagement.exits');
  const emptyMessage = t('longreadEngagement.noData');
  const details = { label: t('courses.details'), expandLabel: () => t('courses.details'), collapseLabel: () => t('courses.details') };
  const timeColumns: Column<Engagement['time'][number]>[] = [
    { key: 'chapter', label: chapter, priority: 'primary', render: (row) => row.title },
    { key: 'seconds', label: t('longreadEngagement.minutes'), priority: 'primary', align: 'end', render: (row) => number.format(row.seconds / 60) },
  ];
  const blockColumns: Column<Block>[] = [
    { key: 'chapter', label: chapter, priority: 'primary', render: (row) => row.chapter },
    { key: 'block', label: block, priority: 'primary', render: (row) => row.block || t('longreadEngagement.blockNumber', { number: row.number }) },
  ];
  const eventColumns: Column<Block>[] = (['opened', 'clicked', 'flipped', 'marker', 'step', 'animation'] as const).map((event) => ({
    key: event, label: t(`longreadEngagement.${event}`), priority: event === 'opened' ? 'primary' : 'secondary', align: 'end',
    render: (row) => number.format(row[event]),
  }));
  const exitColumns: Column<Block>[] = [...blockColumns, { key: 'left', label: t('longreadEngagement.lastBlock'), priority: 'primary', align: 'end', render: (row) => number.format(row.left) }];
  const opened = engagement.blocks.filter((row) => row.interactive && (row.opened || row.clicked || row.flipped || row.marker || row.step || row.animation));
  const left = engagement.blocks.filter((row) => row.left).sort((a, b) => b.left - a.left);
  return <>
    <h2>{time}</h2>
    <DataTable columns={timeColumns} rows={engagement.time.filter((row) => row.seconds)} density="dense" keyExtractor={(row) => row.anchor} label={time} emptyMessage={emptyMessage} responsiveDetails={details} />
    <h2>{opens}</h2>
    <DataTable columns={[...blockColumns, ...eventColumns]} rows={opened} density="dense" keyExtractor={(row) => row.id} label={opens} emptyMessage={emptyMessage} responsiveDetails={details} />
    <h2>{exits}</h2>
    <p>{t('longreadEngagement.leaveWindow')}</p>
    <DataTable columns={exitColumns} rows={left} density="dense" keyExtractor={(row) => row.id} label={exits} emptyMessage={emptyMessage} responsiveDetails={details} />
  </>;
}
