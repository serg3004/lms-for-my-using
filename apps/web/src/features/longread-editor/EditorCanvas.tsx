import { Fragment, type CSSProperties } from 'react';
import { useTranslation } from 'react-i18next';
import { MediaImage } from '../longread-files/Media.js';
import { ThemeFontFaces } from '../longread-theme/FontFaces.js';
import { readBackground } from '../longread-theme/model.js';
import { CanvasBlock } from './CanvasBlock.js';
import { CanvasChapterHead } from './CanvasChapterHead.js';
import { EditorSort } from './EditorSort.js';
import type { EditorModel } from './useEditorModel.js';

/** The «+» between two blocks; «/» on it opens the gallery too. */
function Gap({ m, index }: { m: EditorModel; index: number }) {
  const { t } = useTranslation();
  return <div className="lr-gap"><button type="button" className="ds-button ds-button--text ds-button--icon"
    aria-label={t('longreadCanvas.insertAt', { number: index + 1 })} aria-haspopup="dialog" aria-keyshortcuts="/" title={t('longread.addBlock')}
    disabled={m.available < 1} onClick={() => m.openGallery(index)} onKeyDown={(event) => {
      if (event.key === '/' && !event.altKey && !event.ctrlKey && !event.metaKey) { event.preventDefault(); m.openGallery(index); }
    }} data-here={t('longreadCanvas.here')}>+</button></div>;
}

/** The page of the open chapter, as it is being written. */
export function EditorCanvas({ m, device }: { m: EditorModel; device: string }) {
  const { t } = useTranslation();
  const { chapter, settings, look } = m;
  const background = readBackground(chapter.background);
  return <section className={`lr-canvas longread-reader ${look?.className ?? ''}`} data-device={device} style={look?.style} aria-label={t('longread.workspace')} dir={settings.direction}>
    <ThemeFontFaces theme={settings.theme} />
    <CanvasChapterHead m={m} />
    {chapter.cover?.fileId && <MediaImage image={chapter.cover} />}
    <div className={background ? 'lr-bg' : undefined} style={background ? { '--lr-bg': background } as CSSProperties : undefined}>
      {!chapter.blocks.length && <p>{t('longread.empty')}</p>}
      <EditorSort items={chapter.blocks} onMove={m.moveBlock}>
        {chapter.blocks.map((block, index) => <Fragment key={block.key}>
          <Gap m={m} index={index} />
          <CanvasBlock m={m} block={block} index={index} />
        </Fragment>)}
      </EditorSort>
      <Gap m={m} index={chapter.blocks.length} />
    </div>
  </section>;
}
