import { useTranslation } from 'react-i18next';
import type { EditorChapter } from './model.js';

const CHECKS = ['exercise', 'scenario', 'sorting', 'video'];

/** How far the longread is from a good one: cover, content, a check of knowledge, marks on marked pictures, a name. */
function readiness(title: string, chapters: readonly EditorChapter[], cover: boolean) {
  const blocks = chapters.flatMap((chapter) => chapter.blocks);
  const unmarked = blocks.some((block) => block.type === 'markedimage' && !(block.content.markers as unknown[] | undefined)?.length);
  const done = [cover, blocks.length >= 4, blocks.some((block) => CHECKS.includes(block.type)), !unmarked, !!title.trim()];
  return { done, ready: done.filter(Boolean).length };
}

const NAMES = ['cover', 'blocks', 'check', 'marks', 'title'];

export function Readiness({ title, chapters, cover }: { title: string; chapters: readonly EditorChapter[]; cover: boolean }) {
  const { t } = useTranslation();
  const { done, ready } = readiness(title, chapters, cover);
  const missing = NAMES.filter((_, index) => !done[index]).map((name) => t(`longreadPanel.missing.${name}`)).join(', ');
  return <span className="lr-ready" title={missing || undefined}>
    {t('longreadPanel.readiness', { ready, total: done.length })}
    <meter min={0} max={done.length} value={ready} aria-label={missing || t('longreadPanel.readiness', { ready, total: done.length })} />
  </span>;
}
