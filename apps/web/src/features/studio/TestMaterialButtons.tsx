import type { EditorQuestion } from '../../app/assessment-builder/editorModel.js';
import { MaterialButtons } from './MaterialButtons.js';
import { exportTest, readTest, toEditorQuestions } from './material.js';
import { testTemplates } from './templates.js';

type Props = {
  name: string;
  /** While the test is being tried out there is nothing to add to. */
  hidden: boolean;
  busy: boolean;
  questions: EditorQuestion[];
  onChange: (change: (questions: EditorQuestion[]) => EditorQuestion[]) => void;
};

/** Templates and export of a test: what is loaded joins the draft and is saved with it. */
export function TestMaterialButtons({ name, hidden, busy, questions, onChange }: Props) {
  if (hidden) return null;
  return <MaterialButtons disabled={busy} fileName={name} templates={testTemplates} current={() => exportTest(questions)} read={readTest} onAppend={(material) => onChange((previous) => [...previous, ...toEditorQuestions(material)])} />;
}
