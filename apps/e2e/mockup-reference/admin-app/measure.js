// Runs INSIDE the page (the reference mockup.html or the app): returns the numbers that the layout rules compare.
// The same source is used by scripts/admin-mockup-snapshots.mjs (when the reference is measured) and by
// apps/e2e/tests/admin-mockup-layout.spec.ts. Keep it self-contained: it is passed to page.evaluate as text.
() => {
  const visible = (el) => {
    const r = el.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return false;
    const s = getComputedStyle(el);
    return s.visibility !== 'hidden' && s.display !== 'none' && Number(s.opacity) > 0.05;
  };
  const parse = (c) => {
    const m = /rgba?\(([^)]+)\)/.exec(c);
    if (!m) return null;
    const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  };
  const lum = (c) => {
    const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b);
  };
  const background = (el) => {
    for (let n = el; n; n = n.parentElement) {
      const s = getComputedStyle(n);
      if (s.backgroundImage !== 'none') return null;
      const c = parse(s.backgroundColor);
      if (c && c.a > 0.95) return c;
      if (c && c.a > 0) return null;
    }
    return { r: 255, g: 255, b: 255, a: 1 };
  };
  let minFont = 999;
  let counted = 0;
  let low = 0;
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const seen = new Set();
  for (let t = walker.nextNode(); t; t = walker.nextNode()) {
    if (!t.nodeValue || !t.nodeValue.trim()) continue;
    const el = t.parentElement;
    if (!el || seen.has(el) || /^(SCRIPT|STYLE|NOSCRIPT|TEXTAREA)$/.test(el.tagName) || el.closest('svg,#toast,[aria-hidden="true"],.sr')) continue;
    seen.add(el);
    if (!visible(el)) continue;
    const s = getComputedStyle(el);
    const size = parseFloat(s.fontSize);
    counted += 1;
    if (size < minFont) minFont = size;
    const fg = parse(s.color);
    const bg = background(el);
    if (fg && bg && fg.a > 0.5) {
      const a = lum(fg);
      const b = lum(bg);
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      const large = size >= 24 || (size >= 18.66 && Number(s.fontWeight) >= 700);
      if (ratio < (large ? 3 : 4.5)) low += 1;
    }
  }
  const doc = document.documentElement;
  const containers = [doc, document.body, document.querySelector('.mn'), document.querySelector('#main')].filter(Boolean);
  const overflowX = containers.some((c) => c.scrollWidth > c.clientWidth + 1);
  const main = document.querySelector('#main') || document.querySelector('main') || document.body;
  const mr = main.getBoundingClientRect();
  let columns = 0;
  const grid = [...document.querySelectorAll('.cgrid,.mgrid,.kpis,.kp-row,.grid,.cards')].find((g) => visible(g) && g.children.length > 1);
  if (grid) columns = new Set([...grid.children].filter(visible).map((c) => Math.round(c.getBoundingClientRect().left))).size;
  return {
    overflowX,
    minFont: minFont === 999 ? 0 : Math.round(minFont * 10) / 10,
    fill: Math.round((mr.width / window.innerWidth) * 100) / 100,
    columns,
    textNodes: counted,
    lowContrast: low,
  };
}
