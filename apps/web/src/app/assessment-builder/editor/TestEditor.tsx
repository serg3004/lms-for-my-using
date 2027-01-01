import { useNavigate } from 'react-router-dom';
import type { EditorDocument } from '../editorModel.js';
import { CreationPlacement } from './CreationPlacement.js';
import { TestEditorFooter } from './TestEditorFooter.js';
import { TestEditorHead } from './TestEditorHead.js';
import { TestMainTab } from './TestMainTab.js';
import { TestOtherTabs } from './TestOtherTabs.js';
import { TestQuestionsTab } from './TestQuestionsTab.js';
import { TestSettingsTab } from './TestSettingsTab.js';
import { useTestEditor, type Tab, type TestEditorModel } from './useTestEditor.js';
import { listPath } from './useTestSaving.js';

/** A new test is first placed somewhere; after that the editor opens on its questions. */
function NewTestPlacement({ m }: { m: TestEditorModel }) {
  const navigate = useNavigate();
  const created = (id: string) => {
    const params = new URLSearchParams({ tab: 'questions' });
    if (m.listLink.includes('?')) params.set('list', m.listLink.split('?')[1]);
    navigate(`${listPath}/${id}/edit?${params}`, { replace: true });
  };
  return <div hidden={m.tab !== 'main'}><CreationPlacement onChange={() => m.setPlacementDirty(true)} form={m.form} policy={m.policy} presentation={m.presentation} material={m.material} onCreated={created} onError={m.setFeedback} /></div>;
}

export function TestEditor({ initial, initialTab, listLink }: { initial: EditorDocument | null; initialTab: Tab; listLink: string }) {
  const m = useTestEditor(initial, initialTab, listLink);
  return <div className="assessment-skin">
    <TestEditorHead m={m} />
    <fieldset disabled={m.busy || m.copying || m.pending !== null} className={`admin-theme-settings__fieldset admin-form ${m.tab === 'questions' ? 'assessment-editor-wide' : 'assessment-editor-panel'}`}>
      {!initial && <NewTestPlacement m={m} />}
      {m.tab === 'main' && <TestMainTab m={m} />}
      {m.tab === 'settings' && <TestSettingsTab m={m} />}
      {m.tab === 'questions' && <TestQuestionsTab m={m} />}
      <TestOtherTabs m={m} />
    </fieldset>
    <TestEditorFooter m={m} />
  </div>;
}
