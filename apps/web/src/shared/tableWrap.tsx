import { useEffect, useRef, type ReactNode } from 'react';

/** The frame of a table that may scroll sideways. While it does, it can be reached and scrolled with the keyboard. */
export function TableWrap({ children, className = 'admin-table-wrap' }: { children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const node = ref.current;
    if (!node || typeof ResizeObserver === 'undefined') return undefined;
    const observer = new ResizeObserver(() => {
      if (node.scrollWidth > node.clientWidth + 1) node.tabIndex = 0;
      else node.removeAttribute('tabindex');
    });
    observer.observe(node);
    return () => observer.disconnect();
  }, []);
  return <div className={className} ref={ref}>{children}</div>;
}
