export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}
const intersects = (a: Rect, b: Rect) =>
  a.x < b.x + b.width &&
  a.x + a.width > b.x &&
  a.y < b.y + b.height &&
  a.y + a.height > b.y;
/** Find nearby space without covering the rendered route or endpoint handles. */
export function placePicker(
  area: Rect,
  obstacles: Rect[],
  anchor: { x: number; y: number },
): Rect | undefined {
  const width = Math.min(310, area.width);
  if (width < 180 || area.height < 150) return;
  let best: Rect | undefined,
    score = Infinity;
  const clamp = (n: number, min: number, max: number) =>
    Math.max(min, Math.min(n, max));
  for (const height of [
    ...new Set([360, 280, 220, 160].map((h) => Math.min(h, area.height))),
  ]) {
    const xs = new Set([
      area.x,
      area.x + area.width - width,
      clamp(anchor.x - width / 2, area.x, area.x + area.width - width),
    ]);
    const ys = new Set([
      area.y,
      area.y + area.height - height,
      clamp(anchor.y + 20, area.y, area.y + area.height - height),
      clamp(anchor.y - height - 20, area.y, area.y + area.height - height),
    ]);
    for (let x = area.x; x + width <= area.x + area.width; x += 24) xs.add(x);
    for (let y = area.y; y + height <= area.y + area.height; y += 24) ys.add(y);
    for (const x of xs)
      for (const y of ys) {
        const candidate = { x, y, width, height };
        if (obstacles.some((o) => intersects(candidate, o))) continue;
        const distance =
          Math.hypot(x + width / 2 - anchor.x, y + height / 2 - anchor.y) +
          (360 - height) * 0.6;
        if (distance < score) {
          score = distance;
          best = candidate;
        }
      }
  }
  return best;
}
