"use client";

import { useState, type ChangeEvent, type FormEvent } from "react";
import * as api from "@/lib/api";
import { parseBackup } from "@/lib/backup";
import { download } from "@/lib/download";
import { useGateway } from "@/lib/gateway";
import { formatDuration } from "@/lib/metrics";
import { PRESSURE_UNITS, TEMPERATURE_UNITS, THEMES, usePressureUnit, useTemperatureUnit, useTheme } from "@/lib/storage";
import type { Config } from "@/lib/types";
import { Choice, Row, Section, Switch } from "./controls";

const THEME_LABELS = { system: "Automatic", light: "Light", dark: "Dark" };
const LOG_LEVELS = ["trace", "debug", "info", "warn", "error"];
const LOG_TYPES = { simple: "Simple", structured: "Structured", json: "JSON" };

export function SettingsView() {
  const { config } = useGateway();
  return (
    <>
      <Display />
      {/* Starts over with the saved values whenever they change */}
      <Receiver key={JSON.stringify(gatewaySettings(config))} />
      <Maintenance />
    </>
  );
}

function Display() {
  const [theme, setTheme] = useTheme();
  const [temperature, setTemperature] = useTemperatureUnit();
  const [pressure, setPressure] = usePressureUnit();

  return (
    <Section title="Display">
      <div className="divide-y divide-line border-y border-line">
        <Row title="Appearance">
          <Choice
            label="Appearance"
            options={THEMES.map((value) => ({ value, label: THEME_LABELS[value] }))}
            value={theme}
            onChange={setTheme}
          />
        </Row>
        <Row title="Temperature">
          <Choice
            label="Temperature unit"
            options={TEMPERATURE_UNITS.map((value) => ({ value, label: value === "K" ? "K" : `°${value}` }))}
            value={temperature}
            onChange={setTemperature}
          />
        </Row>
        <Row title="Pressure">
          <Choice
            label="Pressure unit"
            options={PRESSURE_UNITS.map((value) => ({ value, label: value }))}
            value={pressure}
            onChange={setPressure}
          />
        </Row>
      </div>
      <p className="mt-3 text-sm text-muted">These are kept in this browser. Outputs always get °C and Pa.</p>
    </Section>
  );
}

function gatewaySettings(config: Config) {
  return {
    adapter: String(config.hci_index),
    port: String(config.http_listener?.port || 8080),
    allAdvertisements: config.all_advertisements,
    mock: config.use_mock,
    level: config.logging.level || "info",
    type: config.logging.type || "simple",
    timestamps: config.logging.timestamps !== false,
    caller: config.logging.with_caller === true,
  };
}

function Receiver() {
  const { config, changeConfig } = useGateway();
  const saved = gatewaySettings(config);
  const [form, setForm] = useState(saved);
  const [saving, setSaving] = useState(false);
  const set = (change: Partial<typeof form>) => setForm({ ...form, ...change });

  const adapterProblem = /^\d+$/.test(form.adapter) ? undefined : "Write a whole number, usually 0.";
  const port = Number(form.port);
  const portProblem = /^\d+$/.test(form.port) && port >= 1 && port <= 65535 ? undefined : "Ports go from 1 to 65535.";
  const changed = JSON.stringify(form) !== JSON.stringify(saved);

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (adapterProblem || portProblem) return;
    setSaving(true);
    await changeConfig(
      (config) => ({
        ...config,
        hci_index: Number(form.adapter),
        all_advertisements: form.allAdvertisements,
        use_mock: form.mock,
        http_listener: { ...config.http_listener, port },
        logging: {
          ...config.logging,
          level: form.level,
          type: form.type,
          timestamps: form.timestamps,
          with_caller: form.caller,
        },
      }),
      "Settings saved",
    );
    setSaving(false);
  };

  return (
    <Section title="Gateway">
      <form noValidate onSubmit={submit}>
        <div className="divide-y divide-line border-y border-line">
          <Row
            title="Bluetooth adapter"
            hint={adapterProblem ? <span className="text-bad">{adapterProblem}</span> : "Number of the adapter. 0 means hci0."}
          >
            <input
              aria-label="Bluetooth adapter"
              aria-invalid={!!adapterProblem}
              inputMode="numeric"
              value={form.adapter}
              onChange={(event) => set({ adapter: event.target.value })}
              className="input max-w-24"
            />
          </Row>
          <Row title="Demo mode" hint="Shows made-up tags instead of listening to Bluetooth.">
            <Switch label="Demo mode" checked={form.mock} onChange={(mock) => set({ mock })} />
          </Row>
          <Row title="Accept other manufacturers' messages" hint="Tries to read every Bluetooth message, not only those marked as Ruuvi.">
            <Switch
              label="Accept other manufacturers' messages"
              checked={form.allAdvertisements}
              onChange={(allAdvertisements) => set({ allAdvertisements })}
            />
          </Row>
          <Row
            title="Port of this page"
            hint={portProblem ? <span className="text-bad">{portProblem}</span> : "After a restart, open this page on the new port."}
          >
            <input
              aria-label="Port of this page"
              aria-invalid={!!portProblem}
              inputMode="numeric"
              value={form.port}
              onChange={(event) => set({ port: event.target.value })}
              className="input max-w-24"
            />
          </Row>
          <Row title="Log level" hint="Trace writes the most.">
            <select
              aria-label="Log level"
              value={form.level}
              onChange={(event) => set({ level: event.target.value })}
              className="input max-w-36"
            >
              {/* A level set by hand in the file stays available */}
              {[...new Set([...LOG_LEVELS, saved.level])].map((level) => (
                <option key={level} value={level}>
                  {level[0].toUpperCase() + level.slice(1)}
                </option>
              ))}
            </select>
          </Row>
          <Row title="Log format">
            <select
              aria-label="Log format"
              value={form.type}
              onChange={(event) => set({ type: event.target.value })}
              className="input max-w-36"
            >
              {Object.entries(LOG_TYPES).map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </Row>
          <Row title="Timestamps in the log">
            <Switch label="Timestamps in the log" checked={form.timestamps} onChange={(timestamps) => set({ timestamps })} />
          </Row>
          <Row title="Code location in the log" hint="Helps when reporting a problem.">
            <Switch label="Code location in the log" checked={form.caller} onChange={(caller) => set({ caller })} />
          </Row>
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-end gap-4">
          <p className="flex-1 basis-60 text-sm text-muted">These take effect after a restart.</p>
          <button className="button button-primary" disabled={!changed || saving || !!adapterProblem || !!portProblem}>
            {saving ? "Saving…" : "Save"}
          </button>
        </div>
      </form>
    </Section>
  );
}

function Maintenance() {
  const { change, confirm, restart, restarting, version, status, now } = useGateway();

  const exportConfig = () =>
    change(async () => {
      const config = await api.fetchConfig();
      const date = new Date().toISOString().slice(0, 10);
      download(`ruuvi-gateway-${date}.json`, "application/json", JSON.stringify(config, null, 2));
    });

  const importConfig = async (event: ChangeEvent<HTMLInputElement>) => {
    const input = event.target;
    const file = input.files?.[0];
    if (!file) return;
    const text = await file.text();
    input.value = ""; // So that the same file can be chosen again
    await change(async () => {
      const config = parseBackup(text);
      const yes = await confirm({
        title: "Replace the configuration?",
        body: `Tag names, outputs and gateway settings are replaced with the ones in ${file.name}.`,
        action: "Replace",
      });
      if (yes) await api.saveConfig(config);
    });
  };

  return (
    <Section title="Maintenance">
      <div className="divide-y divide-line border-y border-line">
        <Row title="Export configuration" hint="Includes passwords and tokens as plain text, so keep the file private.">
          <button className="button" onClick={exportConfig}>
            Export
          </button>
        </Row>
        <Row title="Import configuration" hint="Replaces everything with an exported file.">
          <label className="button cursor-pointer focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-accent">
            Import
            <input type="file" accept=".json,application/json" onChange={importConfig} className="sr-only" />
          </label>
        </Row>
        <Row
          title="Restart gateway"
          hint={`Running for ${formatDuration(now - status.started_at)}. Needs something that starts it again, such as Docker.`}
        >
          <button className="button" onClick={restart} disabled={restarting}>
            Restart
          </button>
        </Row>
      </div>
      <p className="mt-6 text-sm text-muted">
        Version {version} ·{" "}
        <a href="https://github.com/Saavuori/RuuviGateway" className="underline underline-offset-4 hover:text-ink">
          Source code
        </a>
      </p>
    </Section>
  );
}
