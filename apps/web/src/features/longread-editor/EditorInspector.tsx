import { useTranslation } from 'react-i18next';
import { Tabs } from '../../shared/ui.js';
import { StyleTiles } from '../longread-theme/StyleTiles.js';
import { BackgroundChoice } from './BlockCard.js';
import { BlockSettingsFields } from './BlockSettingsFields.js';
import { BlockTypeFields } from './BlockTypeFields.js';
import { LongreadSettingsPanel } from './LongreadSettingsPanel.js';
import { editableBlock, type EditorBlock } from './model.js';
import type { EditorModel } from './useEditorModel.js';

function InspectorTabs({ m }: { m: EditorModel }) {
  const { t } = useTranslation();
  const { selected } = m;
  const noBlock = !selected || !!m.blockLock(selected.key);
  const open = (key: string) => {
    if (key === 'block') { if (!noBlock) { m.setSettingsOpen(false); m.setBlockPanelOpen(true); } return; }
    m.setBlockPanelOpen(false); m.setSettingsTab(key as 'reading' | 'look'); m.setSettingsOpen(true);
  };
  return <Tabs label={t('longreadPanel.tabsLabel')} idPrefix="lr-inspector" value={m.settingsOpen ? m.settingsTab : 'block'} onChange={open}
    tabs={[{ key: 'block', label: t('longreadPanel.block'), disabled: noBlock }, { key: 'reading', label: t('longreadPanel.reading') }, { key: 'look', label: t('longreadPanel.look') }]} />;
}

/** What is shown while no block is chosen: ready styles and «add a block». */
function EmptyPanel({ m }: { m: EditorModel }) {
  const { t } = useTranslation();
  return <section className="lr-empty-panel" hidden={m.settingsOpen || m.blockPanelVisible} aria-labelledby="lr-empty-title">
    <h2>{t('longreadPanel.oneClick')}</h2>
    <StyleTiles theme={m.editor.document.settings?.theme} onChange={(theme) => m.patchSettings({ theme })} />
    <h2 id="lr-empty-title">{t('longreadPanel.noBlock')}</h2>
    <p>{t('longreadPanel.noBlockHint')}</p>
    <button type="button" className="admin-btn admin-btn--secondary" disabled={m.available < 1} onClick={() => m.openGallery(m.chapter.blocks.length)}>{t('longreadPanel.addBlock')}</button>
  </section>;
}

function SelectedBlockFields({ m, block }: { m: EditorModel; block: EditorBlock }) {
  const { t } = useTranslation();
  const { chapter, chapters } = m;
  return <>
    <p>{t('longreadPanel.blockHint')}</p>
    <BackgroundChoice value={block.settings} onChange={(value) => m.updateBlock(block.key, (item) => ({ ...item, settings: value }))} hidden={block.type === 'section'} />
    <label htmlFor="lr-block-name">{t('longread.blockName')}</label>
    <input id="lr-block-name" maxLength={200} value={block.title ?? ''} onChange={(event) => m.updateBlock(block.key, (item) => ({ ...item, title: event.target.value || null }))} />
    <label htmlFor="lr-move-chapter">{t('longread.moveToChapter')}</label>
    <select id="lr-move-chapter" value={chapter.key} onChange={(event) => m.sendToChapter(block, event.target.value)}>
      {chapters.map((item) => <option key={item.key} value={item.key} disabled={item.key !== chapter.key && item.blocks.length >= 1000}>{item.title || t('longread.untitled')}</option>)}
    </select>
    <BlockSettingsFields value={block.settings} motionOnly={block.type === 'section'} onChange={(value) => m.updateBlock(block.key, (item) => ({ ...item, settings: value }))} />
    {editableBlock(block) && <BlockTypeFields m={m} block={block} />}
  </>;
}

/** The panel beside the page: the chosen block, reading and look. */
export function EditorInspector({ m }: { m: EditorModel }) {
  const { t } = useTranslation();
  const { selected, blockPanelVisible } = m;
  return <div className="lr-inspector" id="lr-inspector-panel" data-idle={!m.settingsOpen && !blockPanelVisible ? '' : undefined}>
    <InspectorTabs m={m} />
    <LongreadSettingsPanel m={m} />
    <EmptyPanel m={m} />
    <aside className="lr-block-settings" id="lr-block-settings" hidden={!blockPanelVisible} aria-labelledby="lr-block-settings-title">
      <div className="lr-block-settings-heading">
        <h2 id="lr-block-settings-title">{t('longread.properties')}</h2>
        <button ref={m.blockPanelClose} type="button" className="ds-button ds-button--text ds-button--icon" aria-label={t('longread.close')} onClick={m.closeBlockPanel}>×</button>
      </div>
      {blockPanelVisible && selected && <SelectedBlockFields m={m} block={selected} />}
    </aside>
  </div>;
}
