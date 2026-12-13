export const TOUCH_QUERY = '(pointer: coarse) and (max-width: 1400px)';
export const isTouchPlay = () => window.matchMedia(TOUCH_QUERY).matches;
export const isRotatedPlay = () =>
  isTouchPlay() && window.matchMedia('(orientation: portrait)').matches;

// A clockwise fallback viewport needs the inverse transform for every touch, not only rendering.
export function localPoint(
  x: number,
  y: number,
  rect: { left: number; top: number; width: number; height: number },
  rotated: boolean
) {
  return rotated
    ? { x: y - rect.top, y: rect.width - (x - rect.left) }
    : { x: x - rect.left, y: y - rect.top };
}
export function localDelta(dx: number, dy: number, rotated: boolean) {
  return rotated ? { x: dy, y: dx === 0 ? 0 : -dx } : { x: dx, y: dy };
}
export async function enterLandscape() {
  if (!isTouchPlay()) return;
  const orientation = screen.orientation as ScreenOrientation & {
    lock?: (value: 'landscape') => Promise<void>;
  };
  try {
    if (
      !document.fullscreenElement &&
      document.documentElement.requestFullscreen
    )
      await document.documentElement.requestFullscreen({
        navigationUI: 'hide',
      });
  } catch {
    /* The CSS landscape viewport also works in embedded browsers. */
  }
  try {
    await orientation?.lock?.('landscape');
  } catch {
    /* iOS and some embedded contexts do not expose orientation locking. */
  }
}
export function leaveLandscape() {
  if (!isTouchPlay()) return;
  try {
    screen.orientation?.unlock?.();
  } catch {
    /* The page may not own a lock. */
  }
  if (document.fullscreenElement)
    void document.exitFullscreen().catch(() => {});
}
