const WINDOW = 'dialog, [role="dialog"], [role="alertdialog"]';

/**
 * A window that is removed (or closed) with the focus in it leaves the keyboard nowhere: the person has to walk the whole page again.
 * This puts the focus back on what opened the window, for every window of the app. A window that returns the focus itself is left alone.
 */
export function keepFocusOnClose(doc: Document = document): () => void {
  const trail: HTMLElement[] = [];
  let held: Element | null = null;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const onFocus = (event: FocusEvent) => {
    const target = event.target;
    if (!(target instanceof HTMLElement)) return;
    held = target.closest(WINDOW);
    if (held) return;
    trail.push(target);
    if (trail.length > 8) trail.shift();
  };

  const goBack = () => {
    if (doc.activeElement && doc.activeElement !== doc.body) return;
    for (const target of [...trail].reverse()) {
      if (!target.isConnected) continue;
      target.focus({ preventScroll: true });
      if (doc.activeElement === target) return;
    }
    const main = doc.querySelector<HTMLElement>('main');
    if (!main) return;
    if (!main.hasAttribute('tabindex')) main.tabIndex = -1;
    main.focus({ preventScroll: true });
  };

  const observer = new MutationObserver(() => {
    if (!held || (held.isConnected && !(held.tagName === 'DIALOG' && !held.hasAttribute('open')))) return;
    held = null;
    clearTimeout(timer);
    // after the window's own way of giving the focus back, if it has one
    timer = setTimeout(goBack, 50);
  });

  doc.addEventListener('focusin', onFocus);
  observer.observe(doc.body, { attributeFilter: ['open'], childList: true, subtree: true });
  return () => {
    clearTimeout(timer);
    observer.disconnect();
    doc.removeEventListener('focusin', onFocus);
  };
}
