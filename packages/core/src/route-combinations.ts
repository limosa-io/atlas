// Pick a compatible set of paths. Entry zero in each pool is the current
// route. A conflict between assigned paths cannot be undone by later choices.
export function minimizeCrossings(
  costs: number[][],
  pair: (i: number, a: number, j: number, b: number) => [number, number],
  budget: number,
) {
  const n = costs.length;
  const conflicts = costs.map((options, i) =>
    options.map((_, a) =>
      costs
        .slice(0, i)
        .map((prior, j) => prior.map((_, b) => pair(i, a, j, b))),
    ),
  );
  const current = new Array<number>(n).fill(0);
  let best = current.slice(),
    minimum = 0,
    visible = 0,
    expense = Infinity;
  for (let i = 0; i < n; i++)
    for (let j = 0; j < i; j++) {
      const [all, shown] = conflicts[i][0][j][0];
      minimum += all;
      visible += shown;
    }
  // The unchanged scene is always feasible. Discard ties with that
  // incumbent, then rank improved solutions by crossings, visible bridges
  // and length plus bends. The proof covers only the supplied options.
  const initial = minimum;
  let bestShown = visible;
  function visit(i: number, total: number, shown: number, cost: number) {
    if (
      --budget < 0 ||
      total > minimum ||
      shown > visible ||
      total === initial ||
      (total === minimum &&
        (shown > bestShown || (shown === bestShown && cost >= expense)))
    )
      return;
    if (i === n) {
      best = current.slice();
      minimum = total;
      expense = cost;
      bestShown = shown;
      return;
    }
    const options = costs[i]
      .map((c, k) => {
        let hits = 0,
          gaps = 0;
        for (let j = 0; j < i; j++) {
          const [a, b] = conflicts[i][k][j][current[j]];
          hits += a;
          gaps += b;
        }
        return { k, hits, gaps, c };
      })
      .sort((a, b) => a.hits - b.hits || a.c - b.c);
    for (const { k, hits, gaps, c } of options) {
      if (budget <= 0 || total + hits > minimum) break;
      current[i] = k;
      visit(i + 1, total + hits, shown + gaps, cost + c);
    }
  }
  visit(0, 0, 0, 0);
  return { choice: best, minimum, optimalInPool: minimum === 0 || budget > 0 };
}
