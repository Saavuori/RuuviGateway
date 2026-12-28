"use client";

import { useMemo, useState, type KeyboardEvent, type PointerEvent } from "react";
import { convert, decimalsOf, formatNumber, unitOf, type Metric } from "@/lib/metrics";
import { gapLimit, niceTicks, segments } from "@/lib/scale";
import type { Units } from "@/lib/storage";
import type { Series } from "@/lib/types";
import { useWidth } from "./controls";

const HEIGHT = 260;
const TOP = 12;
const BOTTOM = 28;
const TIME_STEPS = [5, 10, 15, 30, 60, 120, 180, 240, 360].map((minutes) => minutes * 60_000);

const clock = new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" });
const dayAndClock = new Intl.DateTimeFormat(undefined, { weekday: "short", hour: "2-digit", minute: "2-digit" });

/** Even local clock times, such as every full 3 hours. */
function timeTicks(start: number, end: number, count: number): number[] {
  const step = TIME_STEPS.find((step) => (end - start) / step <= count) ?? TIME_STEPS[TIME_STEPS.length - 1];
  const offset = new Date(end).getTimezoneOffset() * 60_000;
  const ticks = [];
  for (let t = Math.ceil((start - offset) / step) * step + offset; t <= end; t += step) ticks.push(t);
  return ticks;
}

export function HistoryChart({ series, metric, units }: { series: Series; metric: Metric; units: Units }) {
  const [ref, width] = useWidth();
  const [picked, setPicked] = useState<number>();
  const decimals = decimalsOf(metric, units);
  const unit = unitOf(metric, units);

  const points = useMemo(
    () =>
      series.time.flatMap((time, i) => {
        const value = series[metric.key]?.[i];
        return value === null || value === undefined ? [] : [{ time, value: convert(metric, value, units) }];
      }),
    [series, metric, units],
  );

  if (points.length < 2) {
    return (
      <p className="flex items-center justify-center rounded-xl bg-line/30 p-6 text-center text-muted" style={{ minHeight: HEIGHT }}>
        Not enough history yet. The gateway keeps one reading a minute for the last 24 hours, starting over when it restarts.
      </p>
    );
  }

  const values = points.map((point) => point.value);
  const low = Math.min(...values);
  const high = Math.max(...values);
  const average = values.reduce((sum, value) => sum + value, 0) / values.length;
  const margin = Math.max((high - low) * 0.08, 10 ** -decimals * 2);
  const scale = niceTicks(low - margin, high + margin, 4);
  const start = points[0].time;
  const end = points[points.length - 1].time;
  const left = Math.max(...scale.ticks.map((tick) => formatNumber(tick, scale.decimals).length)) * 7.5 + 10;
  const x = (time: number) => left + ((time - start) / (end - start)) * (width - left - 8);
  const y = (value: number) => TOP + ((scale.max - value) / (scale.max - scale.min)) * (HEIGHT - TOP - BOTTOM);
  const at = picked === undefined ? undefined : points[Math.min(picked, points.length - 1)];
  const last = points[points.length - 1];
  const show = (value: number) => `${formatNumber(value, decimals)} ${unit}`.trim();

  const pick = (event: PointerEvent<SVGSVGElement>) => {
    const pointer = event.clientX - event.currentTarget.getBoundingClientRect().left;
    let nearest = 0;
    points.forEach((point, i) => {
      if (Math.abs(x(point.time) - pointer) < Math.abs(x(points[nearest].time) - pointer)) nearest = i;
    });
    setPicked(nearest);
  };

  const onKeyDown = (event: KeyboardEvent) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (!step) return;
    event.preventDefault();
    setPicked(Math.max(0, Math.min(points.length - 1, (picked ?? points.length - 1) + step)));
  };

  return (
    <figure>
      <div ref={ref} className="relative" style={{ height: HEIGHT }}>
        {width > 0 && (
          <svg
            width={width}
            height={HEIGHT}
            role="img"
            tabIndex={0}
            aria-label={`${metric.label}, from ${show(low)} to ${show(high)}, now ${show(last.value)}. Arrow keys move through the readings.`}
            className="touch-pan-y rounded-lg"
            onPointerMove={pick}
            onPointerDown={pick}
            onPointerLeave={() => setPicked(undefined)}
            onFocus={() => setPicked((current) => current ?? points.length - 1)}
            onBlur={() => setPicked(undefined)}
            onKeyDown={onKeyDown}
          >
            {scale.ticks.map((tick) => (
              <g key={tick}>
                <line x1={left} x2={width} y1={y(tick)} y2={y(tick)} stroke="var(--line)" />
                <text x={left - 8} y={y(tick)} dy="0.32em" textAnchor="end" className="fill-muted text-xs">
                  {formatNumber(tick, scale.decimals)}
                </text>
              </g>
            ))}
            {timeTicks(start, end, Math.max(2, Math.floor((width - left) / 80)))
              .filter((tick) => x(tick) > left + 16 && x(tick) < width - 18)
              .map((tick) => (
                <text key={tick} x={x(tick)} y={HEIGHT - 8} textAnchor="middle" className="fill-muted text-xs">
                  {clock.format(tick)}
                </text>
              ))}
            {at && <line x1={x(at.time)} x2={x(at.time)} y1={TOP} y2={HEIGHT - BOTTOM} stroke="var(--control)" />}
            {segments(points, gapLimit(points)).map((segment) => (
              <polyline
                key={segment[0].time}
                points={segment.map((point) => `${x(point.time).toFixed(1)},${y(point.value).toFixed(1)}`).join(" ")}
                fill="none"
                stroke="var(--accent)"
                strokeWidth={2}
                strokeLinejoin="round"
                strokeLinecap="round"
              />
            ))}
            <circle
              cx={x((at ?? last).time)}
              cy={y((at ?? last).value)}
              r={4.5}
              fill="var(--accent)"
              stroke="var(--bg)"
              strokeWidth={2}
            />
          </svg>
        )}
        {at && (
          <div
            className="pointer-events-none absolute top-0 rounded-lg bg-ink px-3 py-1.5 text-sm whitespace-nowrap text-bg"
            style={x(at.time) > width / 2 ? { right: width - x(at.time) + 12 } : { left: x(at.time) + 12 }}
          >
            <span className="font-semibold">{show(at.value)}</span> <span className="opacity-75">{dayAndClock.format(at.time)}</span>
          </div>
        )}
      </div>
      <figcaption className="mt-3 flex flex-wrap gap-x-6 gap-y-1 text-sm text-muted">
        <span>
          Lowest <span className="text-ink">{show(low)}</span>
        </span>
        <span>
          Average <span className="text-ink">{show(average)}</span>
        </span>
        <span>
          Highest <span className="text-ink">{show(high)}</span>
        </span>
      </figcaption>
      <details className="mt-3 text-sm">
        <summary className="w-fit text-muted hover:text-ink">Show as a table</summary>
        <div className="mt-2 max-h-72 overflow-y-auto">
          <table className="w-full max-w-sm">
            <thead className="sticky top-0 bg-bg text-left text-muted">
              <tr>
                <th className="py-1.5 font-normal">Time</th>
                <th className="py-1.5 pr-3 text-right font-normal">
                  {metric.label}
                  {unit && `, ${unit}`}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {points.toReversed().map((point) => (
                <tr key={point.time}>
                  <td className="py-1.5">{dayAndClock.format(point.time)}</td>
                  <td className="py-1.5 pr-3 text-right">{formatNumber(point.value, decimals)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </figure>
  );
}
