import { useId, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import { usePageActions } from '../../../shared/shell/pageActions.js';
import { Dialog } from '../../../shared/ui.js';
import type { EditorChapter } from '../../longread-editor/model.js';
import { FilmPlayer, FilmStart } from './FilmPlayer.js';
import { filmScenes } from './scenes.js';
import './film.css';

/** «Video from the longread»: the material plays by itself, scene after scene, with a voice and subtitles. */
export function FilmButton({ title, chapters }: { title: string; chapters: readonly EditorChapter[] }) {
  const { t, i18n } = useTranslation();
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const [running, setRunning] = useState(false);
  const [options, setOptions] = useState({ voice: true, subtitles: true, speed: 1 });
  const show = () => { setRunning(false); setOpen(true); };
  usePageActions([{ key: 'film', label: t('studio.film.open'), run: show }]);
  const goodbye = t('studio.film.end');
  const scenes = useMemo(() => (open ? filmScenes(title, chapters, goodbye) : []), [open, title, chapters, goodbye]);
  return <>
    <button className="admin-btn admin-btn--secondary" type="button" aria-haspopup="dialog" onClick={show}>{t('studio.film.open')}</button>
    {open && <Dialog className="studio-film" labelledBy={titleId} onClose={() => setOpen(false)} open>
      <div className="studio-film-head"><h2 id={titleId}>{t('studio.film.open')}</h2><button type="button" className="admin-btn admin-btn--secondary" onClick={() => setOpen(false)}>{t('longread.close')}</button></div>
      {running
        ? <FilmPlayer scenes={scenes} subtitles={options.subtitles} options={{ voice: options.voice, speed: options.speed, language: i18n.resolvedLanguage ?? i18n.language }} />
        : <FilmStart scenes={scenes.length} value={options} onChange={setOptions} onStart={() => setRunning(true)} />}
    </Dialog>}
  </>;
}
