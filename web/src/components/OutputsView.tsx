"use client";

import { useId, useState, type FormEvent } from "react";
import { useGateway } from "@/lib/gateway";
import { formatDuration } from "@/lib/metrics";
import { fromForm, isOn, OUTPUTS, problemWith, toForm, type Field, type Output } from "@/lib/outputs";
import { Section, Switch } from "./controls";

export function OutputsView() {
  return (
    <Section title="Outputs">
      <p className="mb-6 max-w-prose text-muted">Where readings are sent. Changes take effect as soon as they are saved.</p>
      <ul className="divide-y divide-line border-y border-line">
        {OUTPUTS.map((output) => (
          <OutputItem key={output.id} output={output} />
        ))}
      </ul>
    </Section>
  );
}

function OutputItem({ output }: { output: Output }) {
  const { config, changeConfig, status, now } = useGateway();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const id = useId();
  const section = config[output.id];
  const on = isOn(section);
  const report = on && output.statusKey ? status.sinks[output.statusKey] : undefined;

  const toggle = async (enabled: boolean) => {
    if (!section) {
      setOpen(true); // Nothing to turn on before it has been set up
      return;
    }
    setBusy(true);
    await changeConfig(
      (config) => ({ ...config, [output.id]: { ...config[output.id], enabled } }),
      `${output.name} turned ${enabled ? "on" : "off"}`,
    );
    setBusy(false);
  };

  return (
    <li className="py-5">
      <div className="flex items-center gap-4 sm:gap-6">
        <div className="min-w-0 flex-1">
          <h3 className="font-medium">{output.name}</h3>
          <p className="text-sm text-muted">
            {report?.is_failing ? (
              <span className="text-warn">
                Unreachable for {formatDuration(now - Date.parse(report.failing_since))}, {report.buffer_size.toLocaleString("en")}{" "}
                waiting
              </span>
            ) : (
              output.description
            )}
          </p>
        </div>
        <button className="button" aria-expanded={open} aria-controls={id} onClick={() => setOpen(!open)}>
          {open ? "Close" : section ? "Edit" : "Set up"}
        </button>
        <Switch label={output.name} checked={on} disabled={busy} onChange={toggle} />
      </div>
      <div id={id}>{open && <OutputForm output={output} onDone={() => setOpen(false)} />}</div>
    </li>
  );
}

function OutputForm({ output, onDone }: { output: Output; onDone: () => void }) {
  const { config, changeConfig } = useGateway();
  const section = config[output.id];
  const on = isOn(section);
  const [form, setForm] = useState(() => toForm(output, section));
  const [checked, setChecked] = useState(false);
  const [saving, setSaving] = useState(false);

  const basic = output.fields.filter((field) => !field.advanced);
  const advanced = output.fields.filter((field) => field.advanced);
  const advancedProblem = checked && advanced.some((field) => problemWith(field, form[field.key]));

  const save = async (enabled: boolean) => {
    setChecked(true);
    if (output.fields.some((field) => problemWith(field, form[field.key]))) return;
    setSaving(true);
    const saved = await changeConfig(
      (config) => ({ ...config, [output.id]: { ...fromForm(output, config[output.id], form), enabled } }),
      enabled === on ? `${output.name} saved` : `${output.name} turned on`,
    );
    setSaving(false);
    if (saved) onDone();
  };

  const inputs = (fields: Field[]) => (
    <div className="grid gap-x-6 gap-y-5 sm:grid-cols-2">
      {fields.map((field) => (
        <FormField
          key={field.key}
          field={field}
          value={form[field.key]}
          problem={checked ? problemWith(field, form[field.key]) : undefined}
          onChange={(value) => setForm({ ...form, [field.key]: value })}
        />
      ))}
    </div>
  );

  return (
    <form
      noValidate
      onSubmit={(event: FormEvent) => {
        event.preventDefault();
        save(true);
      }}
      className="mt-5 rounded-2xl bg-panel p-5 sm:p-6"
    >
      {inputs(basic)}
      {advanced.length > 0 && (
        <details className="mt-6" open={advancedProblem || undefined}>
          <summary className="w-fit text-sm text-muted hover:text-ink">More settings</summary>
          <div className="mt-4">{inputs(advanced)}</div>
        </details>
      )}
      <div className="mt-6 flex flex-wrap justify-end gap-2">
        {!on && (
          <button type="button" className="button" disabled={saving} onClick={() => save(false)}>
            Save without turning on
          </button>
        )}
        <button className="button button-primary" disabled={saving}>
          {saving ? "Saving…" : on ? "Save" : "Save and turn on"}
        </button>
      </div>
    </form>
  );
}

function FormField({
  field,
  value,
  problem,
  onChange,
}: {
  field: Field;
  value: string | boolean;
  problem?: string;
  onChange: (value: string | boolean) => void;
}) {
  const id = useId();
  const [revealed, setRevealed] = useState(false);
  const note = problem ?? field.hint;

  if (typeof value === "boolean") {
    return (
      <div className="flex items-start justify-between gap-4">
        <div>
          <div className="text-sm font-medium">{field.label}</div>
          {note && <div className="mt-0.5 text-sm text-muted">{note}</div>}
        </div>
        <Switch label={field.label} checked={value} onChange={onChange} />
      </div>
    );
  }

  const shared = {
    id,
    value,
    "aria-invalid": problem ? true : undefined,
    "aria-describedby": note ? `${id}-note` : undefined,
    spellCheck: false,
    autoCapitalize: "none",
  };

  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">
        {field.label}
      </label>
      <div className="relative">
        {field.type === "labels" ? (
          <textarea {...shared} rows={3} className="input" onChange={(event) => onChange(event.target.value)} />
        ) : (
          <input
            {...shared}
            type={field.type === "password" && !revealed ? "password" : "text"}
            inputMode={field.type === "number" ? "numeric" : undefined}
            autoComplete={field.type === "password" ? "new-password" : "off"}
            className={`input ${field.type === "password" ? "pr-16" : ""}`}
            onChange={(event) => onChange(event.target.value)}
          />
        )}
        {field.type === "password" && value && (
          <button
            type="button"
            aria-label={`${revealed ? "Hide" : "Show"} ${field.label.toLowerCase()}`}
            onClick={() => setRevealed(!revealed)}
            className="absolute inset-y-0 right-0 px-3 text-sm text-muted hover:text-ink"
          >
            {revealed ? "Hide" : "Show"}
          </button>
        )}
      </div>
      {note && (
        <p id={`${id}-note`} className={`mt-1.5 text-sm ${problem ? "text-bad" : "text-muted"}`}>
          {note}
        </p>
      )}
    </div>
  );
}
