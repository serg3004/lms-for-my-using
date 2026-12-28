import { useEffect, useRef } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';

import type { EditorQuestion } from '../../app/assessment-builder/editorModel.js';
import { MaterialButtons } from './MaterialButtons.js';
import { exportTest, readTest, toEditorQuestions, type TestMaterial } from './material.js';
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
  const location = useLocation(), navigate = useNavigate();
  const arrived = (location.state as { material?: TestMaterial } | null)?.material;
  const taken = useRef(false);
  useEffect(() => {
    if (!arrived || taken.current) return;
    taken.current = true;
    onChange((previous) => [...previous, ...toEditorQuestions(arrived)]);
    navigate(location.pathname, { replace: true, state: null });
  }, [arrived, location.pathname, navigate, onChange]);
  if (hidden) return null;
  return <MaterialButtons disabled={busy} fileName={name} templates={testTemplates} current={() => exportTest(questions)} read={readTest} onAppend={(material) => onChange((previous) => [...previous, ...toEditorQuestions(material)])} />;
}
