import { useId, useRef, useState, type PointerEvent } from 'react';
import { useTranslation } from 'react-i18next';

import { Button } from './ui.js';

/** Plan 28.11 (9): the checked person signs on the screen of whoever fills the sheet. */
type Props = {
  signature?: string | null;
  signerName?: string | null;
  signedAt?: string | null;
  disabled?: boolean;
  /** Without it the block only shows what was signed. */
  onSign?: (input: { signature: string; signerName: string }) => Promise<unknown>;
};

const WIDTH = 600;
const HEIGHT = 200;

function useStrokes() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const drawing = useRef(false);
  const [drawn, setDrawn] = useState(false);
  const pen = () => {
    const context = canvas.current?.getContext('2d');
    if (context) Object.assign(context, { lineWidth: 3, lineCap: 'round', lineJoin: 'round', strokeStyle: '#111', fillStyle: '#111' });
    return context ?? null;
  };
  const point = (event: PointerEvent<HTMLCanvasElement>) => {
    const box = event.currentTarget.getBoundingClientRect();
    return [(event.clientX - box.left) * (WIDTH / (box.width || WIDTH)), (event.clientY - box.top) * (HEIGHT / (box.height || HEIGHT))] as const;
  };
  return {
    canvas, drawn,
    start: (event: PointerEvent<HTMLCanvasElement>) => {
      const context = pen();
      if (!context) return;
      event.currentTarget.setPointerCapture?.(event.pointerId);
      drawing.current = true;
      context.beginPath();
      context.moveTo(...point(event));
    },
    move: (event: PointerEvent<HTMLCanvasElement>) => {
      const context = drawing.current ? pen() : null;
      if (!context) return;
      context.lineTo(...point(event));
      context.stroke();
      setDrawn(true);
    },
    stop: () => { drawing.current = false; },
    clear: () => { pen()?.clearRect(0, 0, WIDTH, HEIGHT); setDrawn(false); },
    /** For whoever cannot draw: the typed name is written on the sheet instead. */
    type: (name: string) => {
      const context = pen();
      if (!context) return;
      context.clearRect(0, 0, WIDTH, HEIGHT);
      context.font = 'italic 48px serif';
      context.fillText(name, 20, HEIGHT / 2 + 16, WIDTH - 40);
      setDrawn(true);
    },
  };
}

function SignaturePad({ initialName, disabled, onSign, onCancel }: { initialName: string; disabled: boolean; onSign: NonNullable<Props['onSign']>; onCancel?: () => void }) {
  const { t } = useTranslation();
  const hintId = useId();
  const strokes = useStrokes();
  const [name, setName] = useState(initialName);
  const [busy, setBusy] = useState(false);
  const locked = disabled || busy;
  async function save() {
    const signature = strokes.canvas.current?.toDataURL('image/png');
    if (!signature) return;
    setBusy(true);
    try {
      await onSign({ signature, signerName: name.trim() });
    } finally {
      setBusy(false);
    }
  }
  return <>
    <label style={{ display: 'grid', gap: 4 }}>{t('checklists.sign.name')}
      <input value={name} maxLength={120} disabled={locked} autoComplete="name" onChange={(event) => setName(event.target.value)} style={{ minHeight: 44 }} />
    </label>
    <p id={hintId} className="admin-form__hint" style={{ margin: 0 }}>{t('checklists.sign.hint')}</p>
    <canvas ref={strokes.canvas} width={WIDTH} height={HEIGHT} role="img" aria-label={t('checklists.sign.title')} aria-describedby={hintId}
      onPointerDown={locked ? undefined : strokes.start} onPointerMove={strokes.move} onPointerUp={strokes.stop} onPointerCancel={strokes.stop}
      style={{ width: '100%', maxWidth: WIDTH, aspectRatio: `${WIDTH} / ${HEIGHT}`, touchAction: 'none', background: '#fff', border: '2px dashed var(--color-border)', borderRadius: 12, cursor: 'crosshair' }} />
    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
      <Button type="button" disabled={locked || !strokes.drawn || !name.trim()} onClick={() => void save()} style={{ minHeight: 44 }}>{t('checklists.sign.save')}</Button>
      <Button type="button" variant="secondary" disabled={locked || !strokes.drawn} onClick={strokes.clear} style={{ minHeight: 44 }}>{t('checklists.sign.clear')}</Button>
      <Button type="button" variant="ghost" disabled={locked || !name.trim()} onClick={() => strokes.type(name.trim())} style={{ minHeight: 44 }}>{t('checklists.sign.typed')}</Button>
      {onCancel && <Button type="button" variant="ghost" disabled={locked} onClick={onCancel} style={{ minHeight: 44 }}>{t('checklists.finishCancel')}</Button>}
    </div>
  </>;
}

export function SignatureBlock({ signature, signerName, signedAt, disabled = false, onSign }: Props) {
  const { t, i18n } = useTranslation();
  const titleId = useId();
  const [again, setAgain] = useState(false);
  if (!signature && !onSign) return null;
  return <section aria-labelledby={titleId} style={{ display: 'grid', gap: 10, marginTop: 20, padding: 16, border: '1px solid var(--color-border)', borderRadius: 16 }}>
    <h3 id={titleId} style={{ margin: 0, fontSize: '1rem' }}>{signature ? '✓ ' : ''}{t('checklists.sign.title')}</h3>
    {signature && !again ? <>
      <img src={signature} alt={t('checklists.sign.done', { name: signerName ?? '' })} style={{ maxWidth: 'min(100%, 300px)', background: '#fff', borderRadius: 8 }} />
      <p style={{ margin: 0 }}>{signerName}{signedAt ? `, ${new Date(signedAt).toLocaleString(i18n.language)}` : ''}</p>
      {onSign && <div><Button type="button" variant="secondary" disabled={disabled} onClick={() => setAgain(true)} style={{ minHeight: 44 }}>{t('checklists.sign.again')}</Button></div>}
    </> : onSign && <SignaturePad initialName={signerName ?? ''} disabled={disabled} onCancel={signature ? () => setAgain(false) : undefined}
      onSign={async (input) => { await onSign(input); setAgain(false); }} />}
  </section>;
}
