import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

import './terms.css';

/** A word of the glossary: `term` may list several forms through a comma, the first one is its name. */
export type GlossaryEntry = { term: string; definition: string };
type Glossary = { pattern: RegExp; entries: Map<string, GlossaryEntry>; show: (entry: GlossaryEntry) => void };
const GlossaryContext = createContext<Glossary | null>(null);

const letter = /^[\p{L}\p{N}]$/u, unspaced = /\p{Script=Han}/u;
/** A form is matched as a whole word, except in writing that puts no spaces between words. */
function bounded(form: string) {
  const escaped = form.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  if (unspaced.test(form)) return escaped;
  return `${letter.test(form[0]!) ? '(?<![\\p{L}\\p{N}])' : ''}${escaped}${letter.test(form.at(-1)!) ? '(?![\\p{L}\\p{N}])' : ''}`;
}
function build(list: GlossaryEntry[] | undefined, show: Glossary['show']): Glossary | null {
  const entries = new Map<string, GlossaryEntry>();
  for (const entry of list ?? []) {
    if (!entry.definition.trim()) continue;
    for (const form of entry.term.split(',').map((item) => item.trim()).filter(Boolean)) entries.set(form.toLocaleLowerCase(), entry);
  }
  if (!entries.size) return null;
  const forms = [...entries.keys()].sort((a, b) => b.length - a.length);
  return { pattern: new RegExp(`(${forms.map(bounded).join('|')})`, 'giu'), entries, show };
}

export function GlossaryProvider({ entries, children }: { entries?: GlossaryEntry[]; children: ReactNode }) {
  const { t } = useTranslation();
  const [shown, setShown] = useState<GlossaryEntry | null>(null);
  const glossary = useMemo(() => build(entries, setShown), [entries]);
  useEffect(() => {
    if (!shown) return;
    const close = (event: KeyboardEvent) => { if (event.key === 'Escape') setShown(null); };
    window.addEventListener('keydown', close);
    return () => window.removeEventListener('keydown', close);
  }, [shown]);
  return <GlossaryContext.Provider value={glossary}>
    {children}
    {shown && <aside className="lg-card lr-no-print" role="status">
      <strong>{shown.term.split(',')[0]!.trim()}</strong>
      <p>{shown.definition}</p>
      <button type="button" className="admin-btn admin-btn--secondary" onClick={() => setShown(null)}>{t('longreadGlossary.close')}</button>
    </aside>}
  </GlossaryContext.Provider>;
}

/** A piece of text with the words of the glossary made pressable; outside a longread it is just the text. */
export function Terms({ text }: { text: string }) {
  const glossary = useContext(GlossaryContext);
  if (!glossary) return text;
  // With one captured group every odd piece is a found word.
  return <>{text.split(glossary.pattern).map((piece, index) => {
    const entry = index % 2 ? glossary.entries.get(piece.toLocaleLowerCase()) : undefined;
    if (!entry) return piece;
    const open = () => glossary.show(entry);
    // Not a <button>: the print styles remove buttons, and the word must stay on paper.
    return <span key={index} className="lg-term" role="button" tabIndex={0} onClick={open} onKeyDown={(event) => { if (event.key === 'Enter' || event.key === ' ') { event.preventDefault(); open(); } }}>{piece}</span>;
  })}</>;
}
