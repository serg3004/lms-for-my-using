import { useTranslation } from 'react-i18next';
import { AssessmentPicture } from '../../features/assessment-materials/AssessmentMaterial.js';
import type { EditorQuestion } from './editorModel.js';

/** PR 621: "what the employee sees" next to the editor of a question. A plain picture of the answer controls that follows every keystroke; nothing in it can be filled. */
export function QuestionSample({ question }: { question: EditorQuestion }) {
  const { t } = useTranslation();
  const d = question.definition;
  const row = (key: string, mark: string, text: string) => <li key={key} className="assessment-editor-sample__row"><span aria-hidden="true">{mark}</span><span>{text || '…'}</span></li>;
  let content;
  if (!d) {
    const mark = question.type === 'multiple_choice' ? '☐' : '○';
    content = <ul className="assessment-editor-sample__list">{question.options.map((option, index) => row(option.id, mark, option.text ?? (option.imageUrl || option.material ? t('admin.assessmentBuilder.editor.sample.picture') : `${t('admin.assessmentBuilder.editor.optionShort')} ${index + 1}`)))}</ul>;
  } else if (d.type === 'true_false') {
    content = <ul className="assessment-editor-sample__list">{row('t', '○', t('longreadExercises.true'))}{row('f', '○', t('longreadExercises.false'))}</ul>;
  } else if (d.type === 'short_answer') {
    content = <div className="assessment-editor-sample__field">{t('admin.assessmentBuilder.editor.sample.yourAnswer')}</div>;
  } else if (d.type === 'fill_blank') {
    content = <div className="assessment-editor-sample__blanks">{d.blanks.map((blank, index) => <span key={blank.id} className="assessment-editor-sample__field">{index + 1}</span>)}</div>;
  } else if (d.type === 'ordering') {
    content = <ol className="assessment-editor-sample__list">{d.correctOrder.map((id, index) => row(id, `${index + 1}.`, d.items.find((item) => item.id === id)?.text ?? ''))}</ol>;
  } else if (d.type === 'matching') {
    content = <div className="assessment-editor-sample__pairs">
      <ul className="assessment-editor-sample__list">{d.left.map((item) => row(item.id, '▸', item.text))}</ul>
      <ul className="assessment-editor-sample__list">{d.right.map((item) => row(item.id, '◂', item.text))}</ul>
    </div>;
  } else if (d.type === 'image_drop') {
    content = <>
      <AssessmentPicture value={d.background} alt="" />
      <p>{t('admin.assessmentBuilder.editor.sample.zones', { zones: d.zones.length, objects: d.objects.length })}</p>
      <ul className="assessment-editor-sample__chips">{d.objects.map((item) => <li key={item.id}>{item.text || '…'}</li>)}</ul>
    </>;
  } else {
    content = <div className="assessment-editor-sample__groups">{d.categories.map((category) => <div key={category.id}>
      <strong>{category.text || '…'}</strong>
    </div>)}<ul className="assessment-editor-sample__chips">{d.cards.map((card) => <li key={card.id}>{card.text || '…'}</li>)}</ul></div>;
  }
  return <aside className="assessment-editor-sample">
    <h4>{t('admin.assessmentBuilder.editor.sample.title')}</h4>
    {content}
  </aside>;
}
