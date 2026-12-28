import { gapLimit, segments } from "@/lib/scale";
import type { Series } from "@/lib/types";

const WIDTH = 120;
const HEIGHT = 32;
const DAY = 24 * 3600_000;

/** Temperature over the last day. The tag's page has the readable chart. */
export function Sparkline({ series, now }: { series?: Series; now: number }) {
  const points = (series?.time ?? []).flatMap((time, i) => {
    const value = series?.temperature?.[i];
    return value === null || value === undefined ? [] : [{ time, value }];
  });
  if (points.length < 2) return null;

  const values = points.map((point) => point.value);
  const middle = (Math.min(...values) + Math.max(...values)) / 2;
  // At least a degree of range, so that sensor noise doesn't look like weather
  const half = Math.max(0.5, (Math.max(...values) - Math.min(...values)) / 2);
  const start = Math.max(points[0].time, now - DAY);
  const x = (time: number) => 1 + ((time - start) / Math.max(1, points[points.length - 1].time - start)) * (WIDTH - 2);
  const y = (value: number) => HEIGHT / 2 - ((value - middle) / half) * (HEIGHT / 2 - 2);

  return (
    <svg width={WIDTH} height={HEIGHT} aria-hidden className="overflow-visible text-control">
      {segments(points, gapLimit(points)).map((segment) => (
        <polyline
          key={segment[0].time}
          points={segment.map((point) => `${x(point.time).toFixed(1)},${y(point.value).toFixed(1)}`).join(" ")}
          fill="none"
          stroke="currentColor"
          strokeWidth={1.5}
          strokeLinejoin="round"
          strokeLinecap="round"
        />
      ))}
    </svg>
  );
}
