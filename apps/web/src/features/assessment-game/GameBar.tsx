import { useTranslation } from 'react-i18next';
import { GAME_LIVES } from '@lms/shared/assessment-policy';

import type { Game } from './game.js';
import './game.css';

export { gameState, handedIn, needsCheck, readyToSubmit, restoredRecords, showsSubmit } from './game.js';

export function GameBar({ game }: { game: Game | null }) {
  const { t } = useTranslation();
  if (!game) return null;
  return <div className="quiz-game" role="status">
    <span className="quiz-game__hearts" role="img" aria-label={t('assessments.game.lives', { count: game.lives })}>
      {Array.from({ length: GAME_LIVES }, (_, index) => <span key={index} className={index < game.lives ? undefined : 'quiz-game__lost'}>❤️</span>)}
    </span>
    {game.combo >= 2 && <strong>{t('assessments.game.combo', { count: game.combo })}</strong>}
    {game.over && <span>{t('assessments.game.over')}</span>}
  </div>;
}
