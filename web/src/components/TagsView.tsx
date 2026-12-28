"use client";

import { useEffect, useState } from "react";
import * as api from "@/lib/api";
import { forwardsAll, useGateway } from "@/lib/gateway";
import { formatDuration, formatValue, isBatteryLow, isSilent, METRICS, readingOf, TEMPERATURE, unitOf } from "@/lib/metrics";
import { isOn, OUTPUTS } from "@/lib/outputs";
import { tagHref } from "@/lib/route";
import { useStored, useUnits } from "@/lib/storage";
import type { Series, Tag } from "@/lib/types";
import { Choice, Section, Switch } from "./controls";
import { Sparkline } from "./Sparkline";
import { TemperatureScale } from "./TemperatureScale";

const SORTS = ["name", "temperature", "signal", "seen"] as const;
const SORT_LABELS = { name: "Name", temperature: "Temperature", signal: "Signal", seen: "Last heard" };
const ROW_METRICS = ["humidity", "pressure", "co2", "pm2p5"];

export function TagsView() {
  const { tags, config, nameOf, isForwarded, now, change } = useGateway();
  const units = useUnits();
  const [sort, setSort] = useStored("ruuvi-sort", SORTS);
  const [search, setSearch] = useState("");
  const [history, setHistory] = useState<Record<string, Series>>({});

  useEffect(() => {
    const load = () =>
      api.fetchHistory({ fields: "temperature", points: 96 }).then(setHistory, () => {
        // The list is fine without the small charts
      });
    load();
    const timer = setInterval(load, 60_000);
    return () => clearInterval(timer);
  }, []);

  const all = forwardsAll(config);
  const outputs = OUTPUTS.filter((output) => isOn(config[output.id]));
  const matches = (mac: string) => `${nameOf(mac)} ${mac}`.toLowerCase().includes(search.trim().toLowerCase());

  const byName = (a: Tag, b: Tag) => nameOf(a.mac).localeCompare(nameOf(b.mac), undefined, { numeric: true });
  const compare: Record<(typeof SORTS)[number], (a: Tag, b: Tag) => number> = {
    name: byName,
    temperature: (a, b) => (b.temperature ?? -Infinity) - (a.temperature ?? -Infinity) || byName(a, b),
    signal: (a, b) => b.rssi - a.rssi,
    seen: (a, b) => b.last_seen - a.last_seen,
  };
  const shown = tags.filter((tag) => matches(tag.mac)).sort(compare[sort]);

  // Named earlier, but not heard since the gateway started
  const heard = new Set(tags.map((tag) => tag.mac));
  const missing = Object.keys(config.tag_names ?? {})
    .map((mac) => mac.toUpperCase())
    .filter((mac) => !heard.has(mac) && matches(mac));

  if (tags.length === 0 && Object.keys(config.tag_names ?? {}).length === 0) {
    return (
      <div className="py-20 text-center">
        <h2 className="text-xl font-semibold">Listening for tags</h2>
        <p className="mx-auto mt-2 max-w-md text-muted">
          RuuviTags in Bluetooth range appear here within a few seconds. If none do, check the Bluetooth adapter in{" "}
          <a href="#/settings" className="text-accent underline underline-offset-4">
            Settings
          </a>
          .
        </p>
      </div>
    );
  }

  return (
    <>
      {tags.some((tag) => tag.temperature !== undefined) && <TemperatureScale tags={tags} />}

      <Section
        title={`${tags.length} ${tags.length === 1 ? "tag" : "tags"}`}
        action={
          <div className="flex flex-1 flex-wrap items-center justify-end gap-3">
            {tags.length + missing.length > 5 || search ? (
              <input
                type="search"
                aria-label="Find a tag"
                placeholder="Find a tag"
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                className="input max-w-52"
              />
            ) : null}
            <label className="flex items-center gap-2 text-sm text-muted">
              Sort by
              <select
                value={sort}
                onChange={(event) => setSort(event.target.value as typeof sort)}
                className="min-h-9 rounded-lg bg-transparent text-ink"
              >
                {SORTS.map((option) => (
                  <option key={option} value={option} className="bg-panel">
                    {SORT_LABELS[option]}
                  </option>
                ))}
              </select>
            </label>
          </div>
        }
      >
        <ul className="divide-y divide-line border-y border-line">
          {shown.map((tag) => (
            <li key={tag.mac} className="relative flex items-center gap-4 py-4 sm:gap-6">
              <div
                className="grid min-w-0 flex-1 grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 sm:grid-cols-[minmax(0,1fr)_6.5rem_minmax(0,1.1fr)_auto] sm:gap-x-6"
              >
                <div className="min-w-0">
                  {/* The link covers the row; the switch sits above it */}
                  <a href={tagHref(tag.mac)} className="block truncate font-medium after:absolute after:inset-0 hover:underline">
                    {nameOf(tag.mac)}
                  </a>
                  <TagState tag={tag} now={now} />
                </div>
                <div className={`text-right text-2xl font-medium whitespace-nowrap ${isSilent(tag, now) ? "text-muted" : ""}`}>
                  {tag.temperature === undefined ? (
                    <span className="text-muted">–</span>
                  ) : (
                    <>
                      {formatValue(TEMPERATURE, tag.temperature, units)}
                      <span className="ml-0.5 text-sm font-normal text-muted">{unitOf(TEMPERATURE, units)}</span>
                    </>
                  )}
                </div>
                <div className="col-span-2 flex flex-wrap gap-x-4 text-sm text-muted sm:col-span-1">
                  {METRICS.filter((metric) => ROW_METRICS.includes(metric.key)).map((metric) => {
                    const value = readingOf(tag, metric);
                    if (value === undefined) return null;
                    const named = metric.key === "co2" || metric.key === "pm2p5";
                    return (
                      <span key={metric.key} title={metric.label} className="whitespace-nowrap">
                        {named && `${metric.label} `}
                        <span className={isSilent(tag, now) ? "" : "text-ink"}>{formatValue(metric, value, units)}</span> {unitOf(metric, units)}
                      </span>
                    );
                  })}
                </div>
                <div className="hidden w-[120px] md:block">
                  <Sparkline series={history[tag.mac]} now={now} />
                </div>
              </div>
              <div className="relative flex">
                <Switch
                  label={`Forward ${nameOf(tag.mac)} to outputs`}
                  checked={isForwarded(tag.mac)}
                  onChange={(on) => change(() => api.setTagForwarded(tag.mac, on))}
                />
              </div>
            </li>
          ))}
          {missing.map((mac) => (
            <li key={mac} className="relative py-4 text-muted">
              <a href={tagHref(mac)} className="block font-medium after:absolute after:inset-0 hover:underline">
                {nameOf(mac)}
              </a>
              <span className="text-sm">Not heard since the gateway started</span>
            </li>
          ))}
          {shown.length + missing.length === 0 && (
            <li className="py-10 text-center text-muted">No tag matches “{search}”.</li>
          )}
        </ul>

        <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
          <p className="max-w-prose text-sm text-muted">
            {outputs.length === 0 ? (
              <>
                Readings stay on this page until you turn on an{" "}
                <a href="#/outputs" className="text-accent underline underline-offset-4">
                  output
                </a>
                .
              </>
            ) : (
              `${all ? "Every tag is" : "Tags that are switched on are"} forwarded to ${new Intl.ListFormat("en").format(outputs.map((output) => output.name))}.`
            )}
            {all && " New tags are included as they appear."}
          </p>
          <Choice
            label="Which tags to forward"
            value={all ? "all" : "selected"}
            options={[
              { value: "all", label: "Forward all" },
              { value: "selected", label: "Only selected" },
            ]}
            onChange={(mode) => change(() => api.setTagFilter(mode))}
          />
        </div>
      </Section>
    </>
  );
}

function TagState({ tag, now }: { tag: Tag; now: number }) {
  if (isSilent(tag, now)) {
    return <div className="text-sm text-warn">Silent for {formatDuration(now - tag.last_seen)}</div>;
  }
  if (isBatteryLow(tag)) return <div className="text-sm text-warn">Battery low</div>;
  const strength = tag.rssi >= -65 ? "Strong" : tag.rssi >= -80 ? "Good" : "Weak";
  return <div className="text-sm text-muted">{strength} signal</div>;
}
