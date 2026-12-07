// How large a drawing is shown in a frame. A scale is CSS pixels per drawing unit: 1 is the size
// PlantUML drew it at, where its text is 13-14 px.

export interface Size { w: number; h: number }

/** Below this scale PlantUML's 13 px labels drop under about 10 px and stop being readable. */
export const READABLE = 0.8;
/** A small drawing is enlarged to fill the frame, but not beyond this. */
export const MAX_FIT = 1.7;
export const MIN_SCALE = 0.05;
export const MAX_SCALE = 4;

export const clampScale = (scale: number) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, scale));

/** The scale that shows the whole drawing inside `room`. */
export function fitScale(room: Size, drawing: Size): number {
  if (room.w <= 0 || room.h <= 0 || drawing.w <= 0 || drawing.h <= 0) return 1;
  return clampScale(Math.min(room.w / drawing.w, room.h / drawing.h, MAX_FIT));
}

/**
 * The scale a drawing opens at. The whole drawing when that is readable; otherwise as wide as
 * the frame, but never below READABLE (a large drawing then opens on its centre and is panned)
 * and never above 1 (it is not enlarged past the size it was drawn at).
 */
export function startScale(room: Size, drawing: Size): number {
  const fit = fitScale(room, drawing);
  if (fit >= READABLE) return fit;
  if (drawing.w <= 0) return fit;
  return clampScale(Math.min(1, Math.max(READABLE, room.w / drawing.w)));
}
