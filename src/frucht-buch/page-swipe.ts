export const SWIPE_DAMPING = 0.72;
export const SWIPE_THRESHOLD_PX = 48;
export const VERTICAL_ABORT_PX = 12;
export const FLICK_MIN_DX = 24;
export const FLICK_VELOCITY = 0.4;

export function isVerticalGesture(dx: number, dy: number): boolean {
  return Math.abs(dy) >= Math.abs(dx) && Math.abs(dy) > VERTICAL_ABORT_PX;
}

export function isHorizontalLock(dx: number, dy: number): boolean {
  return Math.abs(dx) > Math.abs(dy) * 1.2 && Math.abs(dx) > VERTICAL_ABORT_PX;
}

export function isHorizontalSwipe(
  dx: number,
  dy: number,
  velocityX: number,
): boolean {
  const absDx = Math.abs(dx);
  const absDy = Math.abs(dy);
  if (absDx <= absDy) return false;
  if (absDx >= SWIPE_THRESHOLD_PX) return true;
  return absDx >= FLICK_MIN_DX && Math.abs(velocityX) >= FLICK_VELOCITY;
}

export function dampedDragX(dx: number): number {
  return dx * SWIPE_DAMPING;
}
