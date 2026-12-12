import { beforeAll, expect, it } from "vitest";
import { minimizeCrossings } from "../packages/core/src/route-combinations.js";
import { initializeRouter, routeView } from "../packages/core/src/router.js";
import { countRouteCrossings } from "../packages/core/src/crossing-reduction.js";
import { denseFixture } from "../fixtures/crossings.js";
beforeAll(() => initializeRouter());

it("can move three lines together even if no single or paired change helps", () => {
  const result = minimizeCrossings(
    [
      [1, 2],
      [1, 2],
      [1, 2],
    ],
    (_i, a, _j, b) => {
      const count = a === b ? (a === 0 ? 1 : 0) : Infinity;
      return [count, count];
    },
    100,
  );
  expect(result).toEqual({
    choice: [1, 1, 1],
    minimum: 0,
    optimalInPool: true,
  });
});

it("matches exhaustive enumeration including a nonzero minimum and impossible lanes", () => {
  for (let seed = 1; seed < 25; seed++) {
    const costs = Array.from({ length: 5 }, () => [1, 2, 3]);
    const conflict = (
      i: number,
      a: number,
      j: number,
      b: number,
    ): [number, number] => {
      const r = ((seed + i * 13 + a * 7) * (seed + j * 5 + b * 17)) % 19;
      const n = (a || b) && r === 0 ? Infinity : r % 3;
      return [n, n];
    };
    let minimum = Infinity;
    for (let k = 0; k < 3 ** 5; k++) {
      const options = costs.map((_, i) => Math.floor(k / 3 ** i) % 3);
      let total = 0;
      for (let i = 0; i < 5; i++)
        for (let j = 0; j < i; j++)
          total += conflict(i, options[i], j, options[j])[0];
      minimum = Math.min(minimum, total);
    }
    const result = minimizeCrossings(costs, conflict, 1000);
    expect(result.optimalInPool).toBe(true);
    expect(result.minimum).toBe(minimum);
  }
});

it("retains a complete layout when the search budget runs out", () => {
  expect(
    minimizeCrossings(
      [
        [1, 2],
        [1, 2],
      ],
      () => [1, 1],
      1,
    ),
  ).toEqual({ choice: [0, 0], minimum: 1, optimalInPool: false });
});

it("finds compatible lanes in a crowded grid with seven original crossings", () => {
  const view = denseFixture(11).views[0],
    result = routeView(view);
  const paths = result.connections.map((c) => c.routing!.resolved!);
  expect(countRouteCrossings(paths)).toBeLessThanOrEqual(2);
  expect(result.nodes).toEqual(view.nodes);
  expect(result.connections.every((c) => c.routing?.status === "ok")).toBe(
    true,
  );
  expect(routeView(result)).toEqual(result);
});
