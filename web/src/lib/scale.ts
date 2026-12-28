/** Round numbers covering min…max, and the range they span. */
export function niceTicks(min: number, max: number, count: number) {
  const rough = (max - min) / Math.max(1, count);
  const power = 10 ** Math.floor(Math.log10(rough));
  const step = [1, 2, 5, 10].map((n) => n * power).find((n) => n >= rough) ?? 10 * power;
  const first = Math.floor(min / step);
  const last = Math.ceil(max / step);
  const decimals = Math.max(0, -Math.floor(Math.log10(step) + 1e-9));
  const ticks = Array.from({ length: last - first + 1 }, (_, i) => Number(((first + i) * step).toFixed(decimals)));
  return { ticks, min: ticks[0], max: ticks[ticks.length - 1], decimals };
}

/** Splits a series where samples are missing, so that lines don't bridge gaps. */
export function segments<T extends { time: number }>(points: T[], maxGap: number): T[][] {
  const result: T[][] = [];
  points.forEach((point, i) => {
    if (i === 0 || point.time - points[i - 1].time > maxGap) result.push([]);
    result[result.length - 1].push(point);
  });
  return result;
}

/** The longest pause that still counts as continuous, from the typical spacing. */
export function gapLimit(points: { time: number }[]): number {
  const steps = points.slice(1).map((point, i) => point.time - points[i].time);
  steps.sort((a, b) => a - b);
  return Math.max(5 * 60_000, (steps[Math.floor(steps.length / 2)] ?? 0) * 3);
}
