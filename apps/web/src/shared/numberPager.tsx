import { useTranslation } from 'react-i18next';

import { LineIcon } from './lineIcons.js';

/** The pages to show: the first, the last and the neighbours of the current one; `null` stands for «…». */
function pageItems(current: number, pages: number): (number | null)[] {
  const shown = Array.from({ length: pages }, (_, index) => index + 1).filter((page) => page === 1 || page === pages || Math.abs(page - current) <= 1);
  return shown.flatMap((page, index) => (index > 0 && page - shown[index - 1]! > 1 ? [null, page] : [page]));
}

/** Stage 28.5: the pager of the reference under a table: «1–10 из 102», then the numbered pages. Nothing for one page. */
export function NumberPager({ page, perPage, total, onPage }: { page: number; perPage: number; total: number; onPage: (page: number) => void }) {
  const { t } = useTranslation();
  const pages = Math.ceil(total / perPage);
  if (pages <= 1) return null;
  return (
    <div className="num-pager">
      <span>{t('common.pager.range', '{{from}}–{{to}} of {{total}}', { from: (page - 1) * perPage + 1, to: Math.min(total, page * perPage), total })}</span>
      <div>
        <button aria-label={t('common.pager.prev', 'Back')} disabled={page <= 1} onClick={() => onPage(page - 1)} type="button"><LineIcon name="chevronRight" size={18} /></button>
        {pageItems(page, pages).map((item, index) => item === null
          ? <em key={`gap-${index}`}>…</em>
          : <button aria-current={item === page ? 'page' : undefined} key={item} onClick={() => onPage(item)} type="button">{item}</button>)}
        <button aria-label={t('common.pager.next', 'Next')} disabled={page >= pages} onClick={() => onPage(page + 1)} type="button"><LineIcon name="chevronRight" size={18} /></button>
      </div>
    </div>
  );
}
