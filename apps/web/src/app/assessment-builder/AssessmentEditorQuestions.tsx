import { TopicList } from './QuestionExtras.js';
import { AddQuestionMenu } from './AddQuestionMenu.js';
import type { EditorQuestion } from './editorModel.js';
import { QuestionCard } from './QuestionCard.js';
import { QuestionOutline } from './QuestionOutline.js';
import { ReorderList } from './ReorderList.js';
import { useEditorQuestions } from './useEditorQuestions.js';
import '../../features/studio/studio.css';

export function AssessmentEditorQuestions({ questions, onChange, onPreview, single, survey = false, onEditBank, onDetachBank, onOpenBank, onOpenScreens, openRequest }: {
  questions: EditorQuestion[];
  onChange: (questions: EditorQuestion[]) => void;
  onPreview: (index: number) => void;
  single?: boolean;
  /** PR 540: an opinion survey: choice and text questions only, with no points, scoring, correct answers or feedback. */
  survey?: boolean;
  onEditBank?: (id: string) => void;
  onDetachBank?: (id: string) => void;
  /** PR 584: shows "+ From the question bank" last in the add list. */
  onOpenBank?: () => void;
  /** PR 619: the title and final screens of the test are edited on the "Screens" tab; the outline links there. */
  onOpenScreens?: () => void;
  /** PR 623: a link from the preview opens this question's card. */
  openRequest?: { id: string; run: number } | null;
}) {
  const { expanded, changeQuestion, addQuestion, addLikert, openQuestion } = useEditorQuestions({ questions, survey, onChange, openRequest });
  const editor = <div className="edit-layout" data-testid="assessment-editor-questions">
    <ReorderList items={questions} onChange={onChange}>
      {(question, index, reorder) => <QuestionCard change={(patch) => changeQuestion(question.id, patch)} expanded={expanded === question.id}
        index={index} onChange={onChange} onDetachBank={onDetachBank} onEditBank={onEditBank} onPreview={onPreview}
        question={question} questions={questions} reorder={reorder} single={single} survey={survey} />}
    </ReorderList>
    <TopicList questions={questions} />
    {!single && <AddQuestionMenu addLikert={addLikert} addQuestion={addQuestion} onOpenBank={onOpenBank} survey={survey} />}
  </div>;
  if (single) return editor;
  return <div className="assessment-editor-frame">
    <QuestionOutline expanded={expanded} onChange={onChange} onOpenScreens={onOpenScreens} openQuestion={openQuestion} questions={questions} survey={survey} />
    {editor}
  </div>;
}
