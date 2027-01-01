import type { RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import type { LongreadReaderDocument } from '../../shared/api/longreads.js';
import type { useReaderMarks } from './marks.js';
import { ReadChapter } from './ReadChapter.js';
import { ReaderMarksPanel } from './ReaderTools.js';
import { ReadingPreferences, type useReadingPreferences } from './ReadingPreferences.js';

type Chapter = LongreadReaderDocument['chapters'][number];

/** Reading settings, the saved places and reading aloud. */
export function ReaderBar({ data, chapter, offline, slides, chapterReward, reading, marks, article, onSlidesChange, onGo }: {
  data: LongreadReaderDocument; chapter: Chapter; offline: boolean; slides: boolean; chapterReward: boolean;
  reading: ReturnType<typeof useReadingPreferences>; marks: ReturnType<typeof useReaderMarks>; article: RefObject<HTMLElement | null>;
  onSlidesChange: () => void; onGo: (anchor: string, blockId: string) => void;
}) {
  const { t } = useTranslation();
  return <div className="lr-reader-bar lr-no-print">
    <ReadingPreferences {...reading} slides={slides} chapterReward={chapterReward} update={(patch) => {
      if (patch.slides !== undefined && patch.slides !== slides) onSlidesChange();
      reading.update(patch);
    }} />
    {!data.preview && !offline && <details className="lr-reading-preferences" data-reader-bookmarks="">
      <summary className="lr-reader-summary">{t('longreadMarks.panelTitle')}</summary>
      <ReaderMarksPanel chapters={data.chapters} title={chapter.title} state={marks} onGo={onGo} />
    </details>}
    {!data.preview && <ReadChapter key={`${data.lessonId}:${data.version}:${chapter.anchor}`} article={article} title={chapter.title} />}
  </div>;
}
