import { describe, expect, it } from 'vitest';
import { cutArea, cutSide, dragCut, isMoving, shapeCut, turnedSize, MAX_CUT, NO_CUT } from './crop.js';

describe('cropping a picture', () => {
  const size = { width: 1200, height: 800 };
  it('swaps the sides of a picture turned by a quarter', () => {
    expect(turnedSize(size, 1)).toEqual({ width: 800, height: 1200 });
    expect(turnedSize(size, 2)).toEqual(size);
  });
  it('keeps a sliver between opposite sides', () => {
    expect(cutSide({ ...NO_CUT, left: 60 }, 'right', 80).right).toBe(MAX_CUT - 60);
    expect(cutSide(NO_CUT, 'top', -5).top).toBe(0);
  });
  it('takes the middle part of the wanted shape', () => {
    expect(cutArea(size, shapeCut(size, 1))).toEqual({ x: 200, y: 0, width: 800, height: 800 });
    expect(cutArea(size, shapeCut(size, 16 / 9))).toEqual({ x: 0, y: 63, width: 1200, height: 675 });
    expect(shapeCut(size, 0)).toEqual(NO_CUT);
  });
  it('makes a frame from two dragged points in any order', () => {
    expect(dragCut({ x: 0.75, y: 0.9 }, { x: 0.25, y: -1 })).toEqual({ left: 25, top: 0, right: 25, bottom: 10 });
    expect(dragCut({ x: 0.5, y: 0.5 }, { x: 0.51, y: 0.51 })).toBeNull();
  });
  it('knows a moving picture', () => {
    const bytes = (text: string) => new TextEncoder().encode(text);
    expect(isMoving('image/gif', bytes(''))).toBe(true);
    expect(isMoving('image/webp', bytes('RIFF....WEBPVP8X....ANIM'))).toBe(true);
    expect(isMoving('image/png', bytes('PNG....acTL'))).toBe(true);
    expect(isMoving('image/jpeg', bytes('ANIM'))).toBe(false);
  });
});
