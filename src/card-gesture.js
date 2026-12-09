export function trackCardDrag(gesture, x, y) {
  const dx = x - gesture.x;
  const dy = y - gesture.y;
  gesture.travel = Math.max(gesture.travel, Math.hypot(dx, dy));
  gesture.vertical = Math.max(gesture.vertical ?? 0, Math.abs(dy));
  if (!gesture.axis && gesture.travel >= 24) {
    if (Math.abs(dy) > Math.abs(dx) * 1.22) gesture.axis = 'vertical';
    else if (Math.abs(dx) > Math.abs(dy) * 1.28) gesture.axis = 'horizontal';
  }
  return { dx, dy };
}

export function sortingSwipe(gesture, x, y) {
  const { dx, dy } = trackCardDrag(gesture, x, y);
  const distance = Math.abs(dx);
  if (gesture.axis !== 'horizontal' || distance < 105 ||
      Math.abs(dy) > distance * 0.56 || gesture.vertical > distance * 0.67) return null;
  return dx > 0 ? 'sell' : 'keep';
}
