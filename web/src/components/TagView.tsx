"use client";

import { useEffect, useState, type FormEvent } from "react";
import * as api from "@/lib/api";
import { download } from "@/lib/download";
import { useGateway } from "@/lib/gateway";
import {
  DETAILS,
  formatDuration,
  formatNumber,
  formatValue,
  isBatteryLow,
  isSilent,
  METRICS,
  readingOf,
  TEMPERATURE,
  unitOf,
} from "@/lib/metrics";
import { useUnits } from "@/lib/storage";
import type { Series, Tag } from "@/lib/types";
import { Choice, Row, Section, Switch } from "./controls";
import { HistoryChart } from "./HistoryChart";
import { Orientation } from "./Orientation";

const RANGES = [
  { value: 1, label: "1 h" },
  { value: 6, label: "6 h" },
  { value: 24, label: "24 h" },
];

export function TagView({ mac }: { mac: string }) {
  const { tags, config, nameOf, isForwarded, now, change, confirm } = useGateway();
  const tag = tags.find((tag) => tag.mac === mac);
  const savedName = Object.entries(config.tag_names ?? {}).find(([key]) => key.toUpperCase() === mac)?.[1] ?? "";
  const name = nameOf(mac);

  if (!tag && !savedName) {
    return (
      <div className="py-20 text-center">
        <h2 className="text-xl font-semibold">This tag hasn&apos;t been heard</h2>
        <p className="mt-2 text-muted">{mac} isn&apos;t among the tags the gateway has received.</p>
        <a href="#/tags" className="button mt-6">
          Show all tags
        </a>
      </div>
    );
  }

  const forget = async () => {
    const yes = await confirm({
      title: `Forget ${name}?`,
      body: "Its name and history are removed. If the tag is still in range, it appears again as a new one.",
      action: "Forget",
    });
    if (yes && (await change(() => api.forgetTag(mac), `${name} forgotten`))) window.location.hash = "#/tags";
  };

  return (
    <>
      <a href="#/tags" className="text-sm text-muted hover:text-ink">
        ← All tags
      </a>
      <h2 className="mt-3 text-3xl font-semibold tracking-tight text-balance">{name}</h2>
      <p className="mt-1 text-muted">
        {!tag ? (
          "Not heard since the gateway started"
        ) : isSilent(tag, now) ? (
          <span className="text-warn">Silent for {formatDuration(now - tag.last_seen)}</span>
        ) : (
          `Heard ${formatDuration(now - tag.last_seen)} ago`
        )}
        {tag && isBatteryLow(tag) && <span className="text-warn"> · Battery low</span>}
        {tag?.calibration_in_progress && " · Calibrating"}
      </p>

      {tag && <Readings tag={tag} name={name} />}
      {tag && <Details tag={tag} />}

      <Section title="This tag">
        <div className="divide-y divide-line border-y border-line">
          <NameForm key={savedName} mac={mac} saved={savedName} />
          <Row title="Forward to outputs" hint="When off, its readings are only shown here.">
            <Switch
              label="Forward to outputs"
              checked={isForwarded(mac)}
              onChange={(on) => change(() => api.setTagForwarded(mac, on))}
            />
          </Row>
          <Row title="Forget this tag" hint="Removes its name and history from the gateway.">
            <button className="button text-bad" onClick={forget}>
              Forget
            </button>
          </Row>
        </div>
      </Section>
    </>
  );
}

function Readings({ tag, name }: { tag: Tag; name: string }) {
  const { change } = useGateway();
  const units = useUnits();
  const [selected, setSelected] = useState(TEMPERATURE.key);
  const [hours, setHours] = useState(24);
  const [loaded, setLoaded] = useState<{ hours: number; series: Series }>();

  useEffect(() => {
    let current = true;
    const load = async () => {
      try {
        const history = await api.fetchHistory({ mac: tag.mac, hours, points: 360 });
        if (current) setLoaded({ hours, series: history[tag.mac] ?? { time: [] } });
      } catch {
        // Keep what was loaded; a lost connection is already shown on the page
      }
    };
    load();
    const timer = setInterval(load, 60_000);
    return () => {
      current = false;
      clearInterval(timer);
    };
  }, [tag.mac, hours]);

  const metrics = METRICS.filter((metric) => readingOf(tag, metric) !== undefined);
  const metric = metrics.find((metric) => metric.key === selected) ?? metrics[0];

  const saveCsv = () =>
    change(async () => {
      const series = (await api.fetchHistory({ mac: tag.mac, hours }))[tag.mac] ?? { time: [] };
      const fields = METRICS.map((metric) => metric.key).filter((key) => series[key]);
      const lines = series.time.map((time, i) =>
        [new Date(time).toISOString(), ...fields.map((field) => series[field][i] ?? "")].join(","),
      );
      const file = name.replace(/[^\p{L}\p{N}]+/gu, "-").toLowerCase();
      download(`${file}-${new Date().toISOString().slice(0, 10)}.csv`, "text/csv", [["time", ...fields].join(","), ...lines].join("\n"));
    });

  return (
    <div className="mt-8">
      <div role="group" aria-label="Reading to chart" className="grid grid-cols-2 gap-x-4 sm:grid-cols-4 lg:grid-cols-6">
        {metrics.map((option) => (
          <button
            key={option.key}
            aria-pressed={option === metric}
            onClick={() => setSelected(option.key)}
            className="border-b-2 border-line py-3 text-left transition-colors hover:border-control aria-pressed:border-accent"
          >
            <span className="block text-sm text-muted">{option.label}</span>
            <span className="text-xl font-medium">{formatValue(option, readingOf(tag, option)!, units)}</span>{" "}
            <span className="text-sm text-muted">{unitOf(option, units)}</span>
          </button>
        ))}
      </div>

      <div className="mt-8 mb-4 flex flex-wrap items-center justify-between gap-3">
        <h3 className="font-semibold">{metric.label}</h3>
        <div className="flex items-center gap-3">
          <button className="button min-h-9 px-3" onClick={saveCsv}>
            Download CSV
          </button>
          <Choice label="Time range" options={RANGES} value={hours} onChange={setHours} />
        </div>
      </div>
      {loaded ? (
        <div className={`transition-opacity ${loaded.hours === hours ? "" : "opacity-50"}`}>
          <HistoryChart series={loaded.series} metric={metric} units={units} />
        </div>
      ) : (
        <div className="h-[260px]" />
      )}
    </div>
  );
}

function Details({ tag }: { tag: Tag }) {
  const units = useUnits();
  const { acceleration_x: x, acceleration_y: y, acceleration_z: z } = tag;
  const facts: [string, string][] = [
    ...DETAILS.flatMap((metric): [string, string][] => {
      const value = readingOf(tag, metric);
      return value === undefined ? [] : [[metric.label, `${formatValue(metric, value, units)} ${unitOf(metric, units)}`]];
    }),
    ["MAC address", tag.mac],
    ["Data format", tag.data_format === 0xe1 ? "E1" : String(tag.data_format)],
    ["Last heard", new Date(tag.last_seen).toLocaleString()],
  ];
  if (tag.button_pressed_on_boot !== undefined) facts.push(["Button at startup", tag.button_pressed_on_boot ? "Pressed" : "Not pressed"]);
  if (tag.rtc_on_boot !== undefined) facts.push(["Clock at startup", tag.rtc_on_boot ? "Running" : "Not running"]);

  return (
    <Section title="Details">
      <dl className="grid gap-x-10 sm:grid-cols-2">
        {facts.map(([label, value]) => (
          <div key={label} className="flex justify-between gap-4 border-b border-line py-2.5">
            <dt className="text-muted">{label}</dt>
            <dd className="text-right">{value}</dd>
          </div>
        ))}
      </dl>
      {x !== undefined && y !== undefined && z !== undefined && (
        <div className="mt-6 flex flex-wrap items-center gap-x-8 gap-y-2">
          <Orientation x={x} y={y} z={z} />
          <table>
            <caption className="mb-1 text-left text-muted">Position</caption>
            <tbody>
              {(
                [
                  ["X", x, tag.acceleration_angle_from_x],
                  ["Y", y, tag.acceleration_angle_from_y],
                  ["Z", z, tag.acceleration_angle_from_z],
                ] as const
              ).map(([axis, g, angle]) => (
                <tr key={axis}>
                  <th className="pr-6 text-left font-normal text-muted">{axis}</th>
                  <td className="pr-6 text-right">{formatNumber(g, 3)} g</td>
                  <td className="text-right">{angle !== undefined && `${formatNumber(angle, 0)}°`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Section>
  );
}

function NameForm({ mac, saved }: { mac: string; saved: string }) {
  const { change } = useGateway();
  const [name, setName] = useState(saved);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    change(() => api.setTagName(mac, name), name.trim() ? "Name saved" : "Name removed");
  };

  return (
    <Row title="Name" hint="Also used in the outputs. The MAC address identifies the tag when there is no name.">
      <form onSubmit={submit} className="flex w-full gap-2 sm:w-80">
        <input
          aria-label="Name"
          value={name}
          maxLength={60}
          placeholder="Sauna"
          onChange={(event) => setName(event.target.value)}
          className="input"
        />
        <button className="button" disabled={name.trim() === saved}>
          Save
        </button>
      </form>
    </Row>
  );
}
