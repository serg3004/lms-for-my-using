import { refuseFile } from './longread-file-refusal.js';

/** PR 590: limits of a Lottie animation. It is data, never code: expressions, outside files and fonts are refused. */
const MAX_LOTTIE_LAYERS = 300;
const MAX_LOTTIE_DEPTH = 64;
const MAX_LOTTIE_NODES = 400_000;
const MAX_LOTTIE_SIDE = 4096;
const MAX_LOTTIE_FRAME_RATE = 120;

type Lottie = { v?: unknown; fr?: unknown; w?: unknown; h?: unknown; ip?: unknown; op?: unknown; layers?: unknown; assets?: unknown; fonts?: unknown };

const isDimension = (value: unknown) => typeof value === 'number' && Number.isFinite(value) && value > 0;
const isFrame = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);

function parseLottie(bytes: Buffer): Lottie | null {
  try {
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes)) as Lottie | null;
  } catch {
    return refuseFile();
  }
}

/** A version, a positive size and frame rate, a span of frames and a list of layers. */
function hasAnimationHeader(data: Lottie) {
  if (typeof data.v !== 'string' || !/^\d+(?:\.\d+){1,3}$/.test(data.v)) return false;
  if (![data.fr, data.w, data.h].every(isDimension)) return false;
  return isFrame(data.ip) && isFrame(data.op) && data.op > data.ip && Array.isArray(data.layers);
}

function withinLimits(animation: Lottie) {
  return (animation.fr as number) <= MAX_LOTTIE_FRAME_RATE && (animation.w as number) <= MAX_LOTTIE_SIDE && (animation.h as number) <= MAX_LOTTIE_SIDE;
}

// A picture asset may only carry its pixels inside the file; a path or an address would make the player load an outside file.
function loadsOutsideFile(asset: Record<string, unknown>) {
  if (!asset || typeof asset !== 'object' || !('p' in asset)) return false;
  return !(typeof asset.p === 'string' && /^data:image\/(?:png|jpeg|gif|webp);base64,/i.test(asset.p) && !asset.u);
}

/** Layers of the animation together with the layers of its compositions. */
function countLayers(animation: Lottie) {
  let layers = (animation.layers as unknown[]).length;
  if (!Array.isArray(animation.assets)) return layers;
  for (const asset of animation.assets as Record<string, unknown>[]) {
    if (Array.isArray(asset?.layers)) layers += asset.layers.length;
    if (loadsOutsideFile(asset)) refuseFile();
  }
  return layers;
}

function isOutsideFont(font: unknown) {
  if (!font || typeof font !== 'object') return false;
  return 'fPath' in font || ('fOrigin' in font && (font as { fOrigin?: unknown }).fOrigin !== 'n');
}

// Expressions are JavaScript stored as text under the key `x` of an animated property; bezier handles use `x` with numbers.
function refuseExpressions(animation: Lottie) {
  const stack: [unknown, number][] = [[animation, 0]];
  const visit = (key: string | null, item: unknown, depth: number) => {
    if (key === 'x' && typeof item === 'string') refuseFile();
    if (item && typeof item === 'object') stack.push([item, depth + 1]);
  };
  for (let nodes = 0; stack.length; nodes++) {
    const [value, depth] = stack.pop()!;
    if (nodes > MAX_LOTTIE_NODES || depth > MAX_LOTTIE_DEPTH) refuseFile();
    if (Array.isArray(value)) { for (const item of value) visit(null, item, depth); continue; }
    if (!value || typeof value !== 'object') continue;
    for (const [key, item] of Object.entries(value)) visit(key, item, depth);
  }
}

export function validateLottie(bytes: Buffer) {
  const data = parseLottie(bytes);
  if (!data || !hasAnimationHeader(data) || !withinLimits(data)) refuseFile();
  const animation = data!;
  if (countLayers(animation) > MAX_LOTTIE_LAYERS) refuseFile();
  const fontList = (animation.fonts as { list?: unknown } | undefined)?.list;
  if (Array.isArray(fontList) && fontList.some(isOutsideFont)) refuseFile();
  refuseExpressions(animation);
}
