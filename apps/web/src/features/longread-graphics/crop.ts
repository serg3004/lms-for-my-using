/** Cropping and turning a picture: the share cut from each side of the turned picture, in percent. */
export type Cut = { left: number; top: number; right: number; bottom: number };
export type Size = { width: number; height: number };
export const NO_CUT: Cut = { left: 0, top: 0, right: 0, bottom: 0 };
export const MAX_CUT = 95;
export const SHAPES = { free: 0, square: 1, wide43: 4 / 3, wide169: 16 / 9 } as const;

export const turnedSize = ({ width, height }: Size, turns: number): Size => (turns % 2 ? { width: height, height: width } : { width, height });

/** One side moved: the opposite side keeps at least a sliver of the picture between them. */
export function cutSide(cut: Cut, side: keyof Cut, value: number): Cut {
  const opposite = ({ left: 'right', right: 'left', top: 'bottom', bottom: 'top' } as const)[side];
  return { ...cut, [side]: Math.max(0, Math.min(value, MAX_CUT - cut[opposite])) };
}
/** The middle part of the picture with the wanted width to height. */
export function shapeCut(size: Size, ratio: number): Cut {
  if (!ratio) return NO_CUT;
  const wide = size.width / size.height > ratio;
  const spare = Math.max(0, (100 - 100 * (wide ? (ratio * size.height) / size.width : size.width / ratio / size.height)) / 2);
  return wide ? { ...NO_CUT, left: spare, right: spare } : { ...NO_CUT, top: spare, bottom: spare };
}
/** A frame dragged between two points given as shares of the picture; a mere tap changes nothing. */
export function dragCut(a: { x: number; y: number }, b: { x: number; y: number }): Cut | null {
  const inside = (value: number) => Math.max(0, Math.min(100, value * 100));
  const [x1, x2] = [inside(a.x), inside(b.x)].sort((m, n) => m - n) as [number, number];
  const [y1, y2] = [inside(a.y), inside(b.y)].sort((m, n) => m - n) as [number, number];
  return x2 - x1 < 100 - MAX_CUT || y2 - y1 < 100 - MAX_CUT ? null : { left: x1, top: y1, right: 100 - x2, bottom: 100 - y2 };
}
export function cutArea({ width, height }: Size, cut: Cut) {
  const x = Math.round((width * cut.left) / 100), y = Math.round((height * cut.top) / 100);
  return { x, y, width: Math.max(1, Math.round((width * (100 - cut.right)) / 100) - x), height: Math.max(1, Math.round((height * (100 - cut.bottom)) / 100) - y) };
}
/** A moving picture would come out still, so it is not offered for cropping. */
export function isMoving(type: string, start: Uint8Array): boolean {
  if (type === 'image/gif') return true;
  const text = new TextDecoder('latin1').decode(start);
  return type === 'image/webp' ? text.includes('ANIM') : type === 'image/png' && text.includes('acTL');
}
/** The whole turned picture drawn into a canvas of the given size. */
export function drawTurned(context: CanvasRenderingContext2D, image: CanvasImageSource, turns: number, { width, height }: Size) {
  const flat = turnedSize({ width, height }, turns);
  context.save();
  context.translate(width / 2, height / 2);
  context.rotate((turns * Math.PI) / 2);
  context.drawImage(image, -flat.width / 2, -flat.height / 2, flat.width, flat.height);
  context.restore();
}
