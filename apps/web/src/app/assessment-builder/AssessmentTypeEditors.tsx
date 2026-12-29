import type { QuestionDefinition } from '@lms/shared/assessment-question-types';
import { useTranslation } from 'react-i18next';
import { CardSortAuthor } from '../../features/longread-exercises/CardSortQuestion.js';
import { ImageDropAuthor } from '../../features/longread-exercises/ImageDropQuestion.js';
import { HotspotAuthor } from '../../features/longread-exercises/HotspotQuestion.js';
import { NumericAuthor } from '../../features/longread-exercises/NumericQuestion.js';
import { Button } from '../../shared/ui.js';

// PR 621: the editors of the typed questions of a test. They write the same definitions as the forms of longread exercises,
// but they are laid out as compact rows, so that a test author sees the answer the way an employee will.
const variants = (text: string) => text.split('\n');
const limit = 50;

function Row({ children }: { children: React.ReactNode }) {
  return <div className="assessment-editor-line">{children}</div>;
}

function RemoveButton({ disabled, onClick }: { disabled?: boolean; onClick: () => void }) {
  const { t } = useTranslation();
  return <Button type="button" size="sm" variant="secondary" disabled={disabled} aria-label={t('admin.assessmentBuilder.editor.deleteRow')} onClick={onClick}>✕</Button>;
}

function AddButton({ label, disabled, onClick }: { label: string; disabled?: boolean; onClick: () => void }) {
  return <Button type="button" size="sm" variant="secondary" disabled={disabled} onClick={onClick}>+ {label}</Button>;
}

type Own = Extract<QuestionDefinition, { type: 'image_drop' | 'card_sort' | 'hotspot' | 'numeric' }>;
/** Kinds whose editor is shared with the longread exercises. */
function ownEditor(d: Own, patch: (definition: QuestionDefinition) => void) {
  if (d.type === 'image_drop') return <ImageDropAuthor definition={d} onChange={patch} />;
  if (d.type === 'card_sort') return <CardSortAuthor definition={d} onChange={patch} />;
  if (d.type === 'hotspot') return <HotspotAuthor definition={d} onChange={patch} />;
  return <NumericAuthor definition={d} onChange={patch} />;
}

export function AssessmentDefinitionFields({ definition: d, onChange: patch }: { definition: QuestionDefinition; onChange: (definition: QuestionDefinition) => void }) {
  const { t } = useTranslation();
  if (d.type === 'image_drop' || d.type === 'card_sort' || d.type === 'hotspot' || d.type === 'numeric') return ownEditor(d, patch);
  if (d.type === 'true_false') {
    return <label className="assessment-editor-field">{t('longreadExercises.correctAnswer')}
      <select value={String(d.correctAnswer)} onChange={(event) => patch({ ...d, correctAnswer: event.target.value === 'true' })}>
        <option value="true">{t('longreadExercises.true')}</option>
        <option value="false">{t('longreadExercises.false')}</option>
      </select>
    </label>;
  }
  if (d.type === 'matching') {
    const extras = d.right.filter((item) => !d.correctPairs.some((pair) => pair.rightId === item.id));
    return <>
      <p className="assessment-editor-help">{t('longreadExercises.matchingHelp')}</p>
      {d.left.map((left, index) => {
        const right = d.right.find((item) => item.id === d.correctPairs.find((pair) => pair.leftId === left.id)?.rightId);
        if (!right) return null;
        return <Row key={left.id}>
          <input className="assessment-editor-line__text" maxLength={2000} value={left.text} aria-label={t('longreadExercises.leftItem')}
            onChange={(event) => patch({ ...d, left: d.left.map((item, n) => n === index ? { ...item, text: event.target.value } : item) })} />
          <span aria-hidden="true" className="assessment-editor-line__arrow">⇄</span>
          <input className="assessment-editor-line__text" maxLength={2000} value={right.text} aria-label={t('longreadExercises.rightItem')}
            onChange={(event) => patch({ ...d, right: d.right.map((item) => item.id === right.id ? { ...item, text: event.target.value } : item) })} />
          <RemoveButton disabled={d.left.length <= 2} onClick={() => patch({
            ...d, left: d.left.filter((_, n) => n !== index), right: d.right.filter((item) => item.id !== right.id),
            correctPairs: d.correctPairs.filter((pair) => pair.leftId !== left.id),
          })} />
        </Row>;
      })}
      <div><AddButton label={t('longreadExercises.addPair')} disabled={d.left.length >= limit || d.right.length >= limit} onClick={() => {
        const leftId = crypto.randomUUID(), rightId = crypto.randomUUID();
        patch({ ...d, left: [...d.left, { id: leftId, text: '' }], right: [...d.right, { id: rightId, text: '' }], correctPairs: [...d.correctPairs, { leftId, rightId }] });
      }} /></div>
      <h4 className="assessment-editor-subtitle">{t('longreadExercises.extraRight')}</h4>
      <p className="assessment-editor-help">{t('longreadExercises.extraRightHelp')}</p>
      {extras.map((extra) => <Row key={extra.id}>
        <input className="assessment-editor-line__text" maxLength={2000} value={extra.text} aria-label={t('longreadExercises.rightItem')}
          onChange={(event) => patch({ ...d, right: d.right.map((item) => item.id === extra.id ? { ...item, text: event.target.value } : item) })} />
        <RemoveButton onClick={() => patch({ ...d, right: d.right.filter((item) => item.id !== extra.id) })} />
      </Row>)}
      <div><AddButton label={t('longreadExercises.addExtra')} disabled={d.right.length >= limit}
        onClick={() => patch({ ...d, right: [...d.right, { id: crypto.randomUUID(), text: '' }] })} /></div>
    </>;
  }
  if (d.type === 'ordering') {
    return <>
      <p className="assessment-editor-help">{t('longreadExercises.orderingHelp')}</p>
      {d.correctOrder.map((itemId, index) => {
        const item = d.items.find((candidate) => candidate.id === itemId);
        if (!item) return null;
        const swap = (to: number) => {
          const order = [...d.correctOrder];
          [order[to], order[index]] = [order[index]!, order[to]!];
          patch({ ...d, correctOrder: order });
        };
        return <Row key={itemId}>
          <span className="assessment-editor-line__number" aria-hidden="true">{index + 1}</span>
          <input className="assessment-editor-line__text" maxLength={2000} value={item.text} aria-label={t('longreadExercises.item')}
            onChange={(event) => patch({ ...d, items: d.items.map((v) => v.id === itemId ? { ...v, text: event.target.value } : v) })} />
          <Button type="button" size="sm" variant="secondary" disabled={index === 0} aria-label={t('admin.assessmentBuilder.editor.moveUp', { number: index + 1 })} onClick={() => swap(index - 1)}>↑</Button>
          <Button type="button" size="sm" variant="secondary" disabled={index === d.correctOrder.length - 1} aria-label={t('admin.assessmentBuilder.editor.moveDown', { number: index + 1 })} onClick={() => swap(index + 1)}>↓</Button>
          <RemoveButton disabled={d.items.length <= 2} onClick={() => patch({ ...d, items: d.items.filter((v) => v.id !== itemId), correctOrder: d.correctOrder.filter((v) => v !== itemId) })} />
        </Row>;
      })}
      <div><AddButton label={t('longreadExercises.addItem')} disabled={d.items.length >= limit} onClick={() => {
        const item = { id: crypto.randomUUID(), text: '' };
        patch({ ...d, items: [...d.items, item], correctOrder: [...d.correctOrder, item.id] });
      }} /></div>
    </>;
  }
  if (d.type === 'fill_blank') {
    return <>
      <p className="assessment-editor-help">{t('longreadExercises.blankHelp')}</p>
      {d.blanks.map((blank, index) => <div key={index} className="assessment-editor-blank">
        <Row>
          <input className="assessment-editor-line__text" maxLength={2000} value={blank.id} aria-label={t('longreadExercises.blankId')}
            onChange={(event) => patch({ ...d, blanks: d.blanks.map((v, n) => n === index ? { ...v, id: event.target.value } : v) })} />
          <RemoveButton disabled={d.blanks.length <= 1} onClick={() => patch({ ...d, blanks: d.blanks.filter((_, n) => n !== index) })} />
        </Row>
        <textarea rows={2} maxLength={20_000} value={blank.acceptedAnswers.join('\n')} aria-label={t('longreadExercises.acceptedAnswers')}
          onChange={(event) => patch({ ...d, blanks: d.blanks.map((v, n) => n === index ? { ...v, acceptedAnswers: variants(event.target.value) } : v) })} />
      </div>)}
      <div><AddButton label={t('longreadExercises.addBlank')} disabled={d.blanks.length >= limit}
        onClick={() => patch({ ...d, blanks: [...d.blanks, { id: `blank-${crypto.randomUUID()}`, acceptedAnswers: [''] }] })} /></div>
      <CompareFields definition={d} onChange={patch} />
    </>;
  }
  if (d.type === 'short_answer') {
    return <>
      <label className="assessment-editor-check"><input type="checkbox" checked={!!d.manualReview} onChange={(event) => patch({
        ...d, manualReview: event.target.checked, acceptedAnswers: d.acceptedAnswers.filter((answer) => answer.length > 0),
      })} /> {t('assessmentReview.manual')}</label>
      <label className="assessment-editor-field">{t('longreadExercises.acceptedAnswers')}
        <textarea rows={3} maxLength={20_000} value={d.acceptedAnswers.join('\n')} onChange={(event) => patch({ ...d, acceptedAnswers: variants(event.target.value) })} />
      </label>
      <CompareFields definition={d} onChange={patch} />
    </>;
  }
  return null;
}

/** How an answer is compared: case and spaces. Shared by the short answer and the blanks. */
function CompareFields({ definition: d, onChange: patch }: {
  definition: Extract<QuestionDefinition, { type: 'short_answer' | 'fill_blank' }>;
  onChange: (definition: QuestionDefinition) => void;
}) {
  const { t } = useTranslation();
  return <>
    <p className="assessment-editor-help">{t('longreadExercises.variantsHelp')}</p>
    <label className="assessment-editor-check"><input type="checkbox" checked={d.caseSensitive} onChange={(event) => patch({ ...d, caseSensitive: event.target.checked })} /> {t('longreadExercises.caseSensitive')}</label>
    <label className="assessment-editor-field">{t('longreadExercises.whitespace')}
      <select value={d.whitespace} onChange={(event) => patch({ ...d, whitespace: event.target.value as typeof d.whitespace })}>
        {['exact', 'trim', 'collapse'].map((mode) => <option key={mode} value={mode}>{t(`longreadExercises.whitespaceModes.${mode}`)}</option>)}
      </select>
    </label>
  </>;
}
