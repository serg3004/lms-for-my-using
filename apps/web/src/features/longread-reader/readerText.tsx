import { useId, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import type { TFunction } from 'i18next';
import type { Run } from '../longread-editor/model.js';
import { Terms } from '../../shared/terms.js';
import type { ListContent } from './model.js';
import { markerClass } from './variants.js';

export const textStyle: CSSProperties = { overflowWrap: 'anywhere', whiteSpace: 'pre-wrap', lineHeight: 'var(--lr-line-height, 1.8)' };
export const alignStyle = (align?: string): CSSProperties => align ? { textAlign: align as CSSProperties['textAlign'] } : {};
export function Runs({ runs, navigate }: { runs: Run[]; navigate: (chapter: string) => void }) {
  return <>{runs.map((run, index) => {
    // A link is pressed to follow it, so its words are not explained.
    let node: ReactNode = run.href ? run.text : <Terms text={run.text} />;
    if (run.color || run.size || run.uppercase) node = <span style={{ color: run.color, fontSize: run.size, textTransform: run.uppercase ? 'uppercase' : undefined }}>{node}</span>;
    if (run.bold) node = <strong>{node}</strong>;
    if (run.italic) node = <em>{node}</em>;
    if (run.underline) node = <u>{node}</u>;
    if (run.code) node = <code dir="ltr">{node}</code>;
    if (run.href) {
      const href = run.href;
      node = <a href={href} rel="noopener noreferrer" onClick={href.startsWith('#') ? (event) => { event.preventDefault(); navigate(href.slice(1)); } : undefined}><bdi>{node}</bdi></a>;
    }
    return <span key={index}>{node}</span>;
  })}</>;
}
export function List({ content, navigate }: { content: ListContent; navigate: (chapter: string) => void }) {
  let position = 0;
  function render(level: number): ReactNode {
    const children: ReactNode[] = [];
    while (position < content.items.length && content.items[position]!.level === level) {
      const index = position++, item = content.items[index]!;
      const nested = (content.items[position]?.level ?? 0) > level ? render(level + 1) : null;
      children.push(<li key={index}><Runs runs={item.runs} navigate={navigate} />{nested}</li>);
    }
    return content.ordered ? <ol style={{ paddingInlineStart: 24 }}>{children}</ol> : <ul className={markerClass(content.marker)} style={{ paddingInlineStart: 24 }}>{children}</ul>;
  }
  return render(1);
}
export function Code({ code, language, allowCopy, t }: { code: string; language: string; allowCopy: boolean; t: TFunction }) {
  const ref = useRef<HTMLElement>(null); const [copied, setCopied] = useState(false); const id = useId();
  return <section aria-labelledby={id}>
    <div id={id}>{t('longreadReader.code')} · <bdi dir="ltr">{language}</bdi></div>
    <pre dir="ltr" tabIndex={0} style={{ maxWidth: '100%', overflowWrap: 'anywhere', whiteSpace: 'pre-wrap', padding: 16, background: 'var(--color-background)', borderRadius: 8 }}><code ref={ref}>{code}</code></pre>
    {allowCopy && <button className="admin-btn admin-btn--secondary" style={{ minHeight: 44 }} type="button" onClick={() => {
      if (ref.current) { const range = document.createRange(); range.selectNodeContents(ref.current); window.getSelection()?.removeAllRanges(); window.getSelection()?.addRange(range); }
      void navigator.clipboard?.writeText(code).then(() => setCopied(true)).catch(() => setCopied(false));
    }}>{t('longread.copyCode')}</button>}
    {copied && <p className="lr-no-print" role="status">{t('longread.copied')}</p>}
  </section>;
}
