import { useTranslation } from 'react-i18next';
import type { LongreadPublishWarning } from '@lms/shared/longread-theme';

const CODES = ['missing_image_description', 'section_contrast', 'missing_video_transcript', 'heading_order', 'link_text', 'text_contrast'] as const;

/** The accessibility remarks of a longread, grouped by kind, each with the places it concerns. Shown in the publish window and after publishing. */
export function PublishWarnings({ warnings, beforePublish = false }: { warnings: LongreadPublishWarning[]; beforePublish?: boolean }) {
  const { t } = useTranslation();
  return <>{CODES.map((code) => {
    const found = warnings.filter((warning) => warning.code === code);
    if (!found.length) return null;
    return <div key={code}>
      <p>{t(code === 'section_contrast' ? 'longreadSection.contrastWarning' : code === 'missing_image_description' ? (beforePublish ? 'longreadPanel.missingImage' : 'longreadBlockSettings.warning') : `longreadAccessibility.${code}`)}</p>
      <ul>{found.map(({ chapter, chapterIndex, blockIndex }) => <li key={`${chapterIndex}-${blockIndex}`}>
        {chapterIndex === undefined ? t('longreadFiles.documentCover')
          : blockIndex === undefined ? t('longreadBlockSettings.chapterCover', { chapter, number: chapterIndex + 1 })
            : t('longreadBlockSettings.blockLocation', { chapter, number: chapterIndex + 1, block: blockIndex + 1 })}
      </li>)}</ul>
    </div>;
  })}</>;
}
