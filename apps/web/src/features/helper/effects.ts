import type { HelperPrefs } from '@lms/shared/helper';

type Particle = {
  x: number; y: number; vx: number; vy: number; w: number; h: number; r: number; vr: number; life: number; max: number; gravity: number; color: string;
  shape: 'rect' | 'dot' | 'star' | 'ring' | 'line' | 'glyph'; glyph?: string; size?: number;
};

const between = (low: number, high: number) => low + Math.random() * (high - low);
const PALETTE = ['#4f46e5', '#7c3aed', '#9333ea', '#06b6d4', '#34d399', '#fbbf24', '#f472b6', '#ffffff'];

let canvas: HTMLCanvasElement | null = null;
let context: CanvasRenderingContext2D | null = null;
let particles: Particle[] = [];
let running = false;

// Random confetti would make every screenshot of an automated browser different, so tests and screenshots get none.
const motionAllowed = () => !navigator.webdriver && (typeof window.matchMedia !== 'function' || !window.matchMedia('(prefers-reduced-motion: reduce)').matches);

/** One transparent layer over the whole page; it never takes a click. Created on the first effect. */
function layer() {
  if (canvas && context) return context;
  canvas = document.createElement('canvas');
  canvas.setAttribute('aria-hidden', 'true');
  canvas.style.cssText = 'position:fixed;inset:0;width:100%;height:100%;pointer-events:none;z-index:90';
  document.body.appendChild(canvas);
  const resize = () => {
    if (!canvas || !context) return;
    const ratio = window.devicePixelRatio || 1;
    canvas.width = window.innerWidth * ratio;
    canvas.height = window.innerHeight * ratio;
    context.setTransform(ratio, 0, 0, ratio, 0, 0);
  };
  context = canvas.getContext('2d');
  window.addEventListener('resize', resize);
  resize();
  return context;
}

/** An open window (native dialog) lives in the top layer and hides everything below it; a popover is shown above it, so the effect is seen over a window too. */
function onTop(element: HTMLElement) {
  try {
    element.setAttribute('popover', 'manual');
    element.style.cssText += ';margin:0;padding:0;border:0;background:transparent;overflow:visible;color:inherit';
    if (element.matches(':popover-open')) element.hidePopover();
    element.showPopover();
  } catch {
    // An old browser: the effect is shown below an open window, which is still fine.
  }
}

const add = (particle: Partial<Particle> & Pick<Particle, 'x' | 'y'>) => particles.push({ vx: 0, vy: 0, w: 6, h: 4, r: 0, vr: 0, life: 0, max: 90, gravity: 0.28, color: '#fff', shape: 'rect', ...particle });

function frame() {
  const ctx = context;
  if (!ctx) { running = false; return; }
  ctx.clearRect(0, 0, window.innerWidth, window.innerHeight);
  particles = particles.filter((particle) => particle.life < particle.max);
  for (const particle of particles) {
    particle.life += 1;
    particle.vy += particle.gravity;
    particle.vx *= 0.992;
    particle.x += particle.vx;
    particle.y += particle.vy;
    particle.r += particle.vr;
    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, (particle.max - particle.life) / 22));
    ctx.translate(particle.x, particle.y);
    ctx.rotate(particle.shape === 'glyph' ? 0 : particle.r);
    ctx.fillStyle = particle.color;
    ctx.strokeStyle = particle.color;
    if (particle.shape === 'glyph') {
      ctx.font = `${particle.size ?? 20}px system-ui, "Apple Color Emoji", "Segoe UI Emoji", sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(particle.glyph ?? '', 0, 0);
    } else if (particle.shape === 'star') {
      ctx.beginPath();
      for (let index = 0; index < 10; index += 1) { const radius = index % 2 ? particle.w * 0.4 : particle.w; const angle = (index * Math.PI) / 5; ctx.lineTo(Math.cos(angle) * radius, Math.sin(angle) * radius); }
      ctx.closePath();
      ctx.fill();
    } else if (particle.shape === 'ring') {
      ctx.lineWidth = 1.6; ctx.beginPath(); ctx.arc(0, 0, particle.w, 0, 7); ctx.stroke();
    } else if (particle.shape === 'line') {
      ctx.lineWidth = 2.2; ctx.lineCap = 'round'; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(-particle.vx * 1.2, -particle.vy * 1.2); ctx.stroke();
    } else if (particle.shape === 'dot') {
      ctx.beginPath(); ctx.arc(0, 0, particle.w / 2.2, 0, 7); ctx.fill();
    } else {
      ctx.fillRect(-particle.w / 2, -particle.h / 2, particle.w, particle.h);
    }
    ctx.restore();
  }
  if (particles.length) requestAnimationFrame(frame);
  else { running = false; ctx.clearRect(0, 0, window.innerWidth, window.innerHeight); }
}
const run = () => { if (!running) { running = true; requestAnimationFrame(frame); } };

function ripple(x: number, y: number) {
  const ring = document.createElement('i');
  ring.style.cssText = `position:fixed;left:${x}px;top:${y}px;width:12px;height:12px;margin:-6px;border-radius:50%;border:2px solid var(--color-primary);pointer-events:none;z-index:95`;
  document.body.appendChild(ring);
  onTop(ring);
  const animation = ring.animate?.([{ transform: 'scale(1)', opacity: 1 }, { transform: 'scale(9)', opacity: 0 }], { duration: 700, easing: 'ease-out' });
  if (animation) animation.onfinish = () => ring.remove();
  else ring.remove();
}

/** The effect a click makes at one point of the screen. Nothing happens for «no effect» or when the person asked the system for less motion. */
export function playClickEffect(kind: HelperPrefs['clickFx'], x: number, y: number, emoji: string, motion = true) {
  if (kind === 'none' || !motion || !motionAllowed()) return;
  layer();
  if (canvas) onTop(canvas);
  if (kind === 'confetti') {
    for (let index = 0; index < 16; index += 1) {
      const angle = Math.random() * Math.PI * 2; const speed = 6 * (0.35 + Math.random());
      add({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, w: between(5, 12), h: between(3, 8), color: PALETTE[index % PALETTE.length], r: Math.random() * 6, vr: (Math.random() - 0.5) * 0.4, max: between(80, 150), shape: Math.random() < 0.35 ? 'dot' : 'rect' });
    }
  } else if (kind === 'stars') {
    for (let index = 0; index < 10; index += 1) { const angle = Math.random() * 7; const speed = between(3, 8); add({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed - 2, shape: 'star', w: between(5, 12), color: ['#fbbf24', '#fde047', '#fff', '#c4b5fd'][index % 4] as string, max: 50, vr: 0.15, gravity: 0.18 }); }
  } else if (kind === 'hearts') {
    for (let index = 0; index < 8; index += 1) add({ x, y, vx: (Math.random() - 0.5) * 3, vy: -2 - Math.random() * 3, shape: 'glyph', glyph: '♥', color: ['#f43f5e', '#ec4899', '#fb7185'][index % 3] as string, size: between(14, 26), max: 60, gravity: -0.02 });
  } else if (kind === 'bubbles') {
    for (let index = 0; index < 9; index += 1) add({ x: x + (Math.random() - 0.5) * 30, y, vx: (Math.random() - 0.5) * 1.4, vy: -1.4 - Math.random() * 2, shape: 'ring', w: between(5, 14), color: ['#67e8f9', '#a5b4fc', '#fff'][index % 3] as string, max: 70, gravity: -0.012 });
  } else if (kind === 'sparks') {
    for (let index = 0; index < 14; index += 1) { const angle = (index / 14) * Math.PI * 2; const speed = between(4, 8); add({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed, shape: 'line', color: ['#fbbf24', '#fb923c', '#fff'][index % 3] as string, max: 26, gravity: 0 }); }
  } else if (kind === 'ripple') {
    ripple(x, y);
    return;
  } else {
    for (let index = 0; index < 7; index += 1) add({ x, y, vx: (Math.random() - 0.5) * 5, vy: -3 - Math.random() * 4, shape: 'glyph', glyph: emoji, size: between(18, 30), max: 70, gravity: 0.16 });
  }
  run();
}
