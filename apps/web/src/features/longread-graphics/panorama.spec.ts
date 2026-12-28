import { describe, expect, it, vi } from 'vitest';
import { angles, drawView, flat, seenAt, tilt, wrap } from './panorama.js';

const view = { yaw: 0, pitch: 0, width: 800, height: 360 };

describe('the look around a 360° photo', () => {
  it('keeps angles within a turn and the head within its tilt', () => {
    expect([wrap(190), wrap(-190), wrap(360)]).toEqual([-170, 170, 0]);
    expect([tilt(80), tilt(-80), tilt(10)]).toEqual([45, -45, 10]);
  });
  it('shows a place in front in the middle and hides a place behind', () => {
    expect(seenAt(view, 0, 0)).toEqual({ x: 400, y: 180 });
    expect(seenAt(view, 20, 0)!.x).toBeGreaterThan(400);
    expect(seenAt(view, 0, 10)!.y).toBeLessThan(180);
    expect(seenAt(view, 180, 0)).toBeNull();
    expect(seenAt({ ...view, yaw: 180 }, 180, 0)).toEqual({ x: 400, y: 180 });
  });
  it('draws the photo in columns that cover the whole width, from the direction looked at', () => {
    const pen = { drawImage: vi.fn(), clearRect: vi.fn() };
    drawView(pen, {} as CanvasImageSource, { width: 1440, height: 720 }, view);
    const columns = new Set(pen.drawImage.mock.calls.map((call) => call[5] as number));
    expect(columns.size).toBe(400);
    const middle = pen.drawImage.mock.calls.filter((call) => call[5] === 400);
    // Straight ahead is the middle of the photo.
    expect(middle[0]![1]).toBeGreaterThan(719);
    expect(middle[0]![1]).toBeLessThan(723);
  });
  it('turns a click on the flat photo into the angles of a point and back', () => {
    expect(angles(0.75, 0.25)).toEqual({ yaw: 90, pitch: 45 });
    expect(flat(90, 45)).toEqual({ left: '75%', top: '25%' });
  });
});
