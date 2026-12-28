/**
 * The look around a 360° photo. The photo is drawn on a 2D canvas in thin columns, as if it stood on a cylinder around the
 * viewer: no library and no reading of pixels, so a picture from the file storage is drawn as it is.
 */
export const MAX_PITCH = 45;
const BAND = 15;
const RADIAN = Math.PI / 180;

export type View = { yaw: number; pitch: number; width: number; height: number };
/** An angle brought into −180..180. */
export const wrap = (degrees: number) => ((((degrees + 180) % 360) + 360) % 360) - 180;
export const tilt = (pitch: number) => Math.min(MAX_PITCH, Math.max(-MAX_PITCH, pitch));
/** The distance of the eye in screen pixels: a natural angle of view on a wide screen and on a phone. */
export const focal = (view: View) => Math.max(view.width * 0.5, view.height * 0.8);

/** The screen row of an elevation at a column whose distance from the eye is known. */
const row = (view: View, distance: number, elevation: number) => view.height / 2 - distance * (Math.tan(elevation * RADIAN) - Math.tan(view.pitch * RADIAN));

/** Where a place of the photo is seen on the screen, or null when it is out of the view. */
export function seenAt(view: View, yaw: number, pitch: number): { x: number; y: number } | null {
  const turned = wrap(yaw - view.yaw) * RADIAN;
  if (Math.abs(turned) > 1.3) return null;
  const x = view.width / 2 + focal(view) * Math.tan(turned);
  const y = row(view, focal(view) / Math.cos(turned), pitch);
  return x >= 0 && x <= view.width && y >= 0 && y <= view.height ? { x, y } : null;
}

export function drawView(pen: Pick<CanvasRenderingContext2D, 'drawImage' | 'clearRect'>, photo: CanvasImageSource, size: { width: number; height: number }, view: View, step = 2) {
  pen.clearRect(0, 0, view.width, view.height);
  const eye = focal(view), sliceWidth = Math.max(1, (size.width / 360) * ((step / eye) / RADIAN));
  for (let x = 0; x < view.width; x += step) {
    const offset = x + step / 2 - view.width / 2, turned = Math.atan(offset / eye) / RADIAN, distance = Math.hypot(eye, offset);
    const source = Math.min(size.width - sliceWidth, ((wrap(view.yaw + turned) + 180) / 360) * size.width);
    // The photo is linear in the angle of elevation, the screen in its tangent: a few bands are close enough to each other.
    for (let top = 75; top > -75; top -= BAND) {
      const from = row(view, distance, top), to = row(view, distance, top - BAND);
      if (to < 0 || from > view.height) continue;
      pen.drawImage(photo, source, ((90 - top) / 180) * size.height, sliceWidth, (BAND / 180) * size.height, x, from, step + 0.5, to - from + 0.5);
    }
  }
}

/** Where a click on the flat photo lands, as the two angles of a point. */
export const angles = (x: number, y: number) => ({ yaw: Math.round((x - 0.5) * 3600) / 10, pitch: Math.round(Math.min(85, Math.max(-85, (0.5 - y) * 180)) * 10) / 10 });
export const flat = (yaw: number, pitch: number) => ({ left: `${(yaw / 360 + 0.5) * 100}%`, top: `${(0.5 - pitch / 180) * 100}%` });
