import { useState } from 'react';
import { useTranslation } from 'react-i18next';

import { LongreadContent } from '../../longread-reader/LongreadContent.js';
import type { Scene } from './scenes.js';
import { canSpeak, useFilm, type FilmOptions } from './useFilm.js';

function SceneView({ scene }: { scene: Scene }) {
  const { t } = useTranslation();
  if (scene.kind === 'block') {
    return <div className="studio-film-block">
      <LongreadContent blocks={[{ ...scene.block, id: scene.block.key, hidden: false }]} chapter={`film-${scene.block.key}`} allowCopy={false} navigate={() => undefined} t={t} />
    </div>;
  }
  return <div className="studio-film-title">
    {scene.kind === 'chapter' && <span aria-hidden="true">{String(scene.number).padStart(2, '0')}</span>}
    <h3>{scene.title}</h3>
  </div>;
}

/** The running film: the scene, the subtitles and the controls. */
export function FilmPlayer({ scenes, options, subtitles }: { scenes: Scene[]; options: FilmOptions; subtitles: boolean }) {
  const { t } = useTranslation();
  const film = useFilm(scenes, options);
  const scene = scenes[film.index]!;
  return <>
    <progress className="studio-film-progress" max={scenes.length} value={film.index + 1} aria-label={t('studio.film.progress')} />
    <div className="studio-film-stage" key={film.index}><SceneView scene={scene} /></div>
    {subtitles && <p className="studio-film-subtitles" aria-live="polite">{scene.say.slice(0, 220)}</p>}
    <div className="studio-film-controls">
      <button type="button" className="admin-btn admin-btn--secondary" disabled={film.index === 0} onClick={() => film.go(film.index - 1)}>{t('studio.film.back')}</button>
      <button type="button" className="admin-btn admin-btn--primary" onClick={film.toggle}>{t(film.playing ? 'studio.film.pause' : 'studio.film.play')}</button>
      <button type="button" className="admin-btn admin-btn--secondary" disabled={film.index === scenes.length - 1} onClick={() => film.go(film.index + 1)}>{t('studio.film.next')}</button>
      <span role="status">{t('studio.film.scene', { number: film.index + 1, total: scenes.length })}</span>
    </div>
  </>;
}

/** The first screen of the film: how long it lasts and how it should sound. */
export function FilmStart({ scenes, value, onChange, onStart }: { scenes: number; value: { voice: boolean; subtitles: boolean; speed: number }; onChange: (value: { voice: boolean; subtitles: boolean; speed: number }) => void; onStart: () => void }) {
  const { t } = useTranslation();
  const [speaks] = useState(canSpeak);
  return <>
    <p>{t('studio.film.about', { count: scenes })}</p>
    <label className="studio-film-check"><input type="checkbox" checked={value.voice && speaks} disabled={!speaks} onChange={(event) => onChange({ ...value, voice: event.target.checked })} />{t(speaks ? 'studio.film.voice' : 'studio.film.noVoice')}</label>
    <label className="studio-film-check"><input type="checkbox" checked={value.subtitles} onChange={(event) => onChange({ ...value, subtitles: event.target.checked })} />{t('studio.film.subtitles')}</label>
    <label className="studio-film-check">{t('studio.film.speed')}
      <select value={value.speed} onChange={(event) => onChange({ ...value, speed: Number(event.target.value) })}>
        <option value={0.85}>{t('studio.film.slow')}</option><option value={1}>{t('studio.film.usual')}</option><option value={1.25}>{t('studio.film.fast')}</option>
      </select>
    </label>
    <button type="button" className="admin-btn admin-btn--primary" onClick={onStart}>{t('studio.film.watch')}</button>
  </>;
}
