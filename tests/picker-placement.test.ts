import { expect, it } from "vitest";
import { placePicker, type Rect } from "../apps/web/src/picker-placement";
const overlaps = (a: Rect, b: Rect) =>
  a.x < b.x + b.width &&
  a.x + a.width > b.x &&
  a.y < b.y + b.height &&
  a.y + a.height > b.y;
it("avoids a bent connector and its endpoints, rather than only its midpoint", () => {
  const area = { x: 0, y: 0, width: 800, height: 600 };
  const obstacles = [
    { x: 100, y: 100, width: 400, height: 24 },
    { x: 480, y: 100, width: 24, height: 350 },
    { x: 480, y: 430, width: 250, height: 24 },
    { x: 700, y: 415, width: 48, height: 48 },
  ];
  const result = placePicker(area, obstacles, { x: 490, y: 280 });
  expect(result).toBeDefined();
  expect(obstacles.some((o) => overlaps(result!, o))).toBe(false);
  expect(result!.x).toBeGreaterThanOrEqual(0);
  expect(result!.x + result!.width).toBeLessThanOrEqual(area.width);
});
it("requests a separate tray when the canvas has no safe space", () => {
  const area = { x: 0, y: 0, width: 320, height: 240 };
  expect(
    placePicker(area, [{ x: 145, y: 0, width: 30, height: 240 }], {
      x: 160,
      y: 120,
    }),
  ).toBeUndefined();
});
