import type { QuestionType } from '@lms/shared/assessment-question-types';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { emptyQuestionDefinition, surveyQuestionDefinition } from '../../features/longread-exercises/question-author-model.js';
import { newEditorQuestion, retitleQuestion, type EditorQuestion } from './editorModel.js';
import { questionAnchor } from './QuestionCard.js';

type Options = {
  questions: EditorQuestion[]; survey: boolean;
  onChange: (questions: EditorQuestion[]) => void;
  openRequest: { id: string; run: number } | null | undefined;
};

/** Which question is open, and how questions are added and changed. */
export function useEditorQuestions({ questions, survey, onChange, openRequest }: Options) {
  const { t } = useTranslation();
  const [selected, setExpanded] = useState<string | null>(null);
  // PR 627: as in the mockup the opened question is always one of the list (the first by default); the others wait in the contents.
  const expanded = selected !== null && questions.some((item) => item.id === selected) ? selected : questions[0]?.id ?? null;
  function changeQuestion(id: string, patch: Partial<EditorQuestion>) {
    // PR 620: the title follows the question text unless the author set one earlier.
    onChange(questions.map((question) => question.id === id
      ? { ...question, ...patch, ...('text' in patch ? { title: retitleQuestion(question, patch.text ?? null) } : {}) } : question));
  }
  const makeDefinition = survey ? surveyQuestionDefinition : emptyQuestionDefinition;
  function addQuestion(type: QuestionType) {
    const definition = makeDefinition(type);
    // A choice question starts with two empty options, ready to type into.
    const options = definition ? [] : [0, 1].map(() => ({ id: crypto.randomUUID(), text: null, imageUrl: null, isCorrect: false }));
    const question = { ...newEditorQuestion(), type, definition, options };
    onChange([...questions, question]);
    openQuestion(question.id);
  }
  // The five-step agreement scale, ready to use: one answer, options from "strongly disagree" to "strongly agree".
  function addLikert() {
    const question = { ...newEditorQuestion(), type: 'single_choice' as const,
      options: [1, 2, 3, 4, 5].map((step) => ({ id: crypto.randomUUID(), text: t(`admin.assessmentBuilder.survey.likert${step}`), imageUrl: null, isCorrect: false })) };
    onChange([...questions, question]);
    setExpanded(question.id);
  }
  function openQuestion(id: string) {
    setExpanded(id);
    window.requestAnimationFrame(() => document.getElementById(questionAnchor(id))?.scrollIntoView({ block: 'start' }));
  }
  useEffect(() => { if (openRequest) openQuestion(openRequest.id); }, [openRequest]);
  return { expanded, changeQuestion, addQuestion, addLikert, openQuestion };
}
