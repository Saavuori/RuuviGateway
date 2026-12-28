"use client";

import { useMemo, useState } from "react";
import { useGateway } from "@/lib/gateway";
import { convert, formatValue, isSilent, TEMPERATURE } from "@/lib/metrics";
import { niceTicks } from "@/lib/scale";
import { tagHref } from "@/lib/route";
import { useUnits } from "@/lib/storage";
import type { Tag } from "@/lib/types";
import { useWidth } from "./controls";

const ROW = 24;
const LABEL_LIMIT = 9; // Rows of labels, before the rest are left as plain dots
const GAP = 14;

/** Blue below, red above, neutral around room temperature. Takes °C. */
function tint(celsius: number): string {
  const share = celsius < 20 ? Math.min(1, (20 - celsius) / 35) : Math.min(1, (celsius - 20) / 45);
  return `color-mix(in oklab, var(${celsius < 20 ? "--cold" : "--hot"}) ${Math.round(share * 100)}%, var(--mild))`;
}

let context: CanvasRenderingContext2D | null | undefined;
function textWidth(text: string): number {
  context ??= document.createElement("canvas").getContext("2d");
  if (!context) return text.length * 8;
  context.font = '500 14px "Schibsted Grotesk Variable", system-ui, sans-serif';
  return context.measureText(text).width;
}

/** All tags on one shared thermometer, laid on its side. */
export function TemperatureScale({ tags }: { tags: Tag[] }) {
  const { nameOf, now } = useGateway();
  const units = useUnits();
  const [ref, width] = useWidth();
  const [active, setActive] = useState<string>();

  const drawing = useMemo(() => {
    if (!width) return null;
    const points = tags
      .filter((tag) => tag.temperature !== undefined)
      .map((tag) => {
        const name = nameOf(tag.mac);
        const text = `${formatValue(TEMPERATURE, tag.temperature!, units)}°`;
        const celsius = tag.temperature!;
        const shown = name.length > 18 ? `${name.slice(0, 17)}…` : name;
        return {
          mac: tag.mac,
          name,
          shown,
          text: units.temperature === "K" ? text.slice(0, -1) : text,
          celsius,
          value: convert(TEMPERATURE, celsius, units),
          size: textWidth(`${shown}  ${text}`) + 8,
          silent: isSilent(tag, now),
        };
      })
      .sort((a, b) => a.value - b.value);
    const low = points[0].value;
    const high = points[points.length - 1].value;
    const margin = Math.max(1, (high - low) * 0.06);
    const min = low - margin;
    const max = high + margin;
    const ticks = niceTicks(min, max, Math.max(3, Math.floor(width / 90))).ticks.filter((tick) => tick >= min && tick <= max);

    // As wide as possible, while every label still fits on the right
    const perUnit = points.reduce(
      (scale, point) => Math.min(scale, (width - 6 - point.size) / (point.value - min)),
      (width - 12) / (max - min),
    );
    const x = (value: number) => 6 + (value - min) * perUnit;

    // Labels hang to the right of their stem like flags. Going from right to
    // left, each one is raised above the flags it would otherwise run into.
    const placed: { x: number; row: number }[] = [];
    const flags = points
      .toReversed()
      .map((point) => {
        const at = x(point.value);
        const row = placed.reduce((row, other) => (other.x < at + point.size + GAP ? Math.max(row, other.row + 1) : row), 0);
        placed.push({ x: at, row });
        return { ...point, x: at, row };
      })
      .toReversed();
    const rows = Math.min(LABEL_LIMIT, Math.max(...flags.map((flag) => flag.row)) + 1);
    const celsiusAt = (value: number) =>
      units.temperature === "F" ? (value - 32) / 1.8 : units.temperature === "K" ? value - 273.15 : value;
    const stops = Array.from({ length: 13 }, (_, i) => tint(celsiusAt(min + ((max - min) * i) / 12)));
    return { flags, ticks, x, rows, start: x(min), end: x(max), stops };
  }, [tags, nameOf, now, units, width]);

  const axis = drawing ? drawing.rows * ROW + 16 : 0;

  return (
    <div ref={ref} className="relative mb-10" style={{ height: axis + 30 }}>
      {drawing && (
        <>
          <div
            className="absolute h-[3px] rounded-full"
            style={{
              top: axis,
              left: drawing.start,
              width: drawing.end - drawing.start,
              background: `linear-gradient(to right, ${drawing.stops.join(", ")})`,
            }}
          />
          {drawing.ticks.map((tick) => (
            <span
              key={tick}
              aria-hidden
              className="absolute -translate-x-1/2 text-xs text-muted"
              style={{ top: axis + 14, left: drawing.x(tick) }}
            >
              {String(tick).replace("-", "−")}
              {units.temperature !== "K" && "°"}
            </span>
          ))}
          <ul>
            {drawing.flags.map((flag) => {
              const top = axis - 16 - (flag.row + 1) * ROW + 8;
              const isActive = active === flag.mac;
              return (
                <li key={flag.mac} className={flag.silent ? "opacity-70" : ""}>
                  {flag.row < LABEL_LIMIT && (
                    <span
                      aria-hidden
                      className={`absolute w-px ${isActive ? "bg-ink" : "bg-line"}`}
                      style={{ left: flag.x - 0.5, top: top + 4, height: axis - top - 4 }}
                    />
                  )}
                  <a
                    href={tagHref(flag.mac)}
                    onPointerEnter={() => setActive(flag.mac)}
                    onPointerLeave={() => setActive(undefined)}
                    title={flag.name}
                    className={`absolute flex h-6 items-center gap-1.5 rounded pl-2 text-sm whitespace-nowrap ${flag.row < LABEL_LIMIT ? "" : "sr-only"}`}
                    style={{ left: flag.x, top }}
                  >
                    <span className={isActive ? "text-ink" : "text-muted"}>{flag.shown}</span>
                    <span className="font-medium">{flag.text}</span>
                  </a>
                  <span
                    aria-hidden
                    className="absolute size-3 -translate-x-1/2 rounded-full ring-2 ring-bg"
                    style={{ left: flag.x, top: axis - 4.5, background: tint(flag.celsius) }}
                  />
                </li>
              );
            })}
          </ul>
        </>
      )}
    </div>
  );
}
