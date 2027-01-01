import { useEffect, useRef, useState } from 'react';

type Leave = { proceed: () => void };

/** PR 417: leaving with unsaved settings (the back link, a menu link, closing the tab) asks what to do. */
export function useLeaveBuilder(unsaved: boolean, onBack: () => void) {
  const [leave, setLeave] = useState<Leave | null>(null);
  const bypass = useRef(false);
  useEffect(() => {
    if (!unsaved) return undefined;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ''; };
    const guard = (event: MouseEvent) => {
      if (bypass.current || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey) return;
      const link = (event.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null;
      if (!link || link.getAttribute('href')?.startsWith('#') || link.target === '_blank') return;
      event.preventDefault();
      event.stopPropagation();
      setLeave({ proceed: () => { bypass.current = true; link.click(); bypass.current = false; } });
    };
    window.addEventListener('beforeunload', warn);
    document.addEventListener('click', guard, true);
    return () => { window.removeEventListener('beforeunload', warn); document.removeEventListener('click', guard, true); };
  }, [unsaved]);
  return {
    leave,
    stay: () => setLeave(null),
    requestBack() {
      if (unsaved) setLeave({ proceed: onBack });
      else onBack();
    },
    /** Goes where the person was going without asking again. */
    go(target: Leave) { bypass.current = true; target.proceed(); bypass.current = false; },
  };
}
