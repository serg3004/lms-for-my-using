import { HotspotReview } from '../../features/longread-exercises/HotspotQuestion.js';
import type { AttemptAnswerResult } from '../../shared/api/types.js';

/** Stage 28.11: an answer given on a picture is read on the picture; nothing for the other kinds. */
export function AnswerPicture({ answer }: { answer: AttemptAnswerResult }) {
  const definition = answer.question.definition;
  if (definition?.type !== 'hotspot') return null;
  const key = answer.correctDefinition;
  return <HotspotReview background={definition.background} point={answer.response?.type === 'hotspot' ? answer.response.point : null}
    zones={key?.type === 'hotspot' ? key.zones : undefined} />;
}
