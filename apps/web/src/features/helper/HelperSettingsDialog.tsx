import { HELPER_CLICK_EFFECTS, HELPER_EMOJIS, HELPER_MASCOTS, HELPER_SIZE, HELPER_SOUND_PACKS, type HelperPrefs } from '@lms/shared/helper';
import { useId } from 'react';
import { useTranslation } from 'react-i18next';

import { Dialog } from '../../shared/ui.js';
import { HELPER_CORNERS, updateHelper, useHelper, useNarrowScreen } from './helperPrefs.js';
import { Mascot } from './mascots.js';
import { playSound } from './sound.js';

const FX_ICON: Record<HelperPrefs['clickFx'], string> = { none: '⊘', confetti: '🎊', stars: '⭐', hearts: '💖', bubbles: '🫧', sparks: '✨', ripple: '◎', emoji: '😀' };

/** Stage 27.20: the window «Помощник, эффекты и звук»: who helps, the effect on a tap and the sound. */
export function HelperSettingsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const titleId = useId();
  const helper = useHelper();
  const narrow = useNarrowScreen();

  return (
    <Dialog className="hp-dialog hp-dialog--wide" labelledBy={titleId} onClose={onClose} open={open}>
      <div className="hp-dialog__head">
        <h2 id={titleId}>{t('helper.title')}</h2>
        <button aria-label={t('helper.close')} className="admin-btn admin-btn--secondary" onClick={onClose} type="button">✕</button>
      </div>
      <section aria-labelledby={`${titleId}-who`} className="hp-sec">
        <h3 id={`${titleId}-who`}>{t('helper.who')}</h3>
        <div className="hp-cards">
          {HELPER_MASCOTS.map((id) => (
            <button aria-pressed={helper.mascot === id} className="hp-card" key={id} onClick={() => { updateHelper({ mascot: id }); playSound('pop'); }} type="button">
              <span className="hp-card__art"><Mascot id={id} /></span>
              <b>{t(`helper.mascot.${id}.0`)}</b>
              <small>{t(`helper.mascot.${id}.1`)}</small>
            </button>
          ))}
        </div>
        <div className="hp-row">
          <label className="hp-check"><input checked={narrow ? helper.show && helper.phone : helper.show} onChange={(event) => (narrow ? updateHelper(event.target.checked ? { show: true, phone: true } : { phone: false }) : updateHelper({ show: event.target.checked }))} type="checkbox" />{t('helper.show')}</label>
          <label className="hp-range">{t('helper.size')}
            <input max={Math.round(HELPER_SIZE.max * 100)} min={Math.round(HELPER_SIZE.min * 100)} onChange={(event) => updateHelper({ size: Number(event.target.value) / 100 })} type="range" value={Math.round(helper.size * 100)} />
          </label>
        </div>
        <div className="as-seg" role="group" aria-label={t('helper.place')}>
          {HELPER_CORNERS.map((corner) => <button aria-pressed={helper.corner === corner} className={helper.corner === corner ? 'as-seg__on' : undefined} key={corner} onClick={() => updateHelper({ corner })} type="button">{t(`helper.corner.${corner}`)}</button>)}
        </div>
        <p className="rp-muted">{t('helper.placeHint')}</p>
      </section>
      <section aria-labelledby={`${titleId}-fx`} className="hp-sec">
        <h3 id={`${titleId}-fx`}>{t('helper.fxTitle')}</h3>
        <div className="hp-cards hp-cards--fx">
          {HELPER_CLICK_EFFECTS.map((id) => (
            <button aria-pressed={helper.clickFx === id} className="hp-card hp-card--fx" key={id} onClick={() => updateHelper({ clickFx: id })} type="button">
              <span aria-hidden="true" className="hp-card__icon">{FX_ICON[id]}</span>
              <b>{t(`helper.fx.${id}`)}</b>
            </button>
          ))}
        </div>
        {helper.clickFx === 'emoji' ? (
          <div className="hp-chips">
            {HELPER_EMOJIS.map((emoji) => (
              <button aria-label={t('helper.emojiLabel', { emoji })} aria-pressed={helper.emoji === emoji} className="hp-chip" key={emoji} onClick={() => updateHelper({ emoji })} type="button">{emoji}</button>
            ))}
          </div>
        ) : null}
        <div className="hp-pad" data-helper-pad="" role="note">{t('helper.pad')}</div>
      </section>
      <section aria-labelledby={`${titleId}-snd`} className="hp-sec">
        <h3 id={`${titleId}-snd`}>{t('helper.soundTitle')}</h3>
        <div className="hp-packs">
          {HELPER_SOUND_PACKS.map((id) => (
            <div className="hp-pack" key={id}>
              <button aria-pressed={helper.pack === id} className="hp-pack__main" onClick={() => { updateHelper({ pack: id }); playSound('ok', id, true); }} type="button">
                <b>{t(`helper.pack.${id}.0`)}</b><small>{t(`helper.pack.${id}.1`)}</small>
              </button>
              <button aria-label={t('helper.listen', { name: t(`helper.pack.${id}.0`) })} className="admin-btn admin-btn--secondary" onClick={() => playSound('ok', id, true)} type="button">▶</button>
            </div>
          ))}
        </div>
        <div className="hp-row">
          <label className="hp-check"><input checked={helper.sound} onChange={(event) => updateHelper({ sound: event.target.checked })} type="checkbox" />{t('helper.soundOn')}</label>
          <label className="hp-range">{t('helper.volume')}
            <input max={100} min={0} onChange={(event) => updateHelper({ volume: Number(event.target.value) / 100 })} type="range" value={Math.round(helper.volume * 100)} />
          </label>
          <label className="hp-check"><input checked={helper.motion} onChange={(event) => updateHelper({ motion: event.target.checked })} type="checkbox" />{t('helper.motion')}</label>
        </div>
      </section>
      <div className="ds-dialog__actions">
        <button className="admin-btn admin-btn--primary" onClick={onClose} type="button">{t('helper.done')}</button>
      </div>
    </Dialog>
  );
}
