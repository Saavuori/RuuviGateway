import type { OutputConfig, OutputId } from "./types";

export interface Field {
  /** Key in the output's config section; "buffer.max_size" is nested. */
  key: string;
  label: string;
  hint?: string;
  type?: "text" | "password" | "number" | "duration" | "switch" | "labels";
  required?: boolean;
  advanced?: boolean;
}

export interface Output {
  id: OutputId;
  /** Key in the gateway's status report, if it reports on this output. */
  statusKey?: string;
  name: string;
  description: string;
  defaults: OutputConfig;
  fields: Field[];
}

const interval: Field = {
  key: "minimum_interval",
  label: "Shortest interval",
  type: "duration",
  hint: "Per tag. Readings that arrive sooner are skipped. For example 10s or 1m.",
};

const influxAdvanced: Field[] = [
  {
    key: "additional_tags",
    label: "Extra labels",
    type: "labels",
    advanced: true,
    hint: "Added to every point. One per line, such as site=cabin.",
  },
  {
    key: "buffer.max_size",
    label: "Points kept while unreachable",
    type: "number",
    advanced: true,
    hint: "Held in memory. 500000 if left empty, about 1 GB when full.",
  },
  {
    key: "buffer.retry_interval",
    label: "Retry interval",
    type: "duration",
    advanced: true,
    hint: "30s if left empty.",
  },
];

export const OUTPUTS: Output[] = [
  {
    id: "mqtt_publisher",
    name: "MQTT",
    description: "Home Assistant and other subscribers",
    defaults: {
      broker_url: "tcp://localhost:1883",
      client_id: "ruuvi-gateway",
      topic_prefix: "ruuvi_measurements",
      minimum_interval: "1s",
      retain_messages: true,
      homeassistant_discovery_prefix: "homeassistant",
    },
    fields: [
      { key: "broker_url", label: "Broker", required: true, hint: "For example tcp://192.168.1.10:1883" },
      { key: "topic_prefix", label: "Topic prefix", required: true, hint: "Readings go to prefix/MAC as JSON." },
      { key: "username", label: "Username" },
      { key: "password", label: "Password", type: "password" },
      {
        key: "homeassistant_discovery_prefix",
        label: "Home Assistant discovery prefix",
        hint: "Usually homeassistant. Leave empty to turn discovery off.",
      },
      interval,
      { key: "retain_messages", label: "Retain messages", type: "switch", hint: "New subscribers get the latest reading at once." },
      { key: "publish_raw", label: "Also publish each value to its own topic", type: "switch" },
      { key: "client_id", label: "Client ID", advanced: true, hint: "Must be unique on the broker." },
      { key: "lwt_topic", label: "Availability topic", advanced: true, hint: "Tells subscribers whether the gateway is online." },
      { key: "lwt_online_payload", label: "Online message", advanced: true },
      { key: "lwt_offline_payload", label: "Offline message", advanced: true },
    ],
  },
  {
    id: "influxdb_publisher",
    statusKey: "influxdb",
    name: "InfluxDB 2",
    description: "Time series database",
    defaults: {
      url: "http://localhost:8086",
      bucket: "ruuvi",
      measurement: "ruuvi_measurements",
      minimum_interval: "1s",
    },
    fields: [
      { key: "url", label: "Address", required: true, hint: "For example http://192.168.1.10:8086" },
      { key: "auth_token", label: "Token", type: "password" },
      { key: "org", label: "Organization" },
      { key: "bucket", label: "Bucket", required: true },
      { key: "measurement", label: "Measurement" },
      interval,
      ...influxAdvanced,
    ],
  },
  {
    id: "influxdb3_publisher",
    statusKey: "influxdb3",
    name: "InfluxDB 3",
    description: "Time series database, self-hosted or cloud",
    defaults: {
      url: "https://us-east-1-1.aws.cloud2.influxdata.com",
      database: "ruuvi",
      measurement: "ruuvi_measurements",
      minimum_interval: "1s",
    },
    fields: [
      { key: "url", label: "Address", required: true },
      { key: "auth_token", label: "Token", type: "password" },
      { key: "database", label: "Database", required: true },
      { key: "measurement", label: "Measurement" },
      interval,
      ...influxAdvanced,
    ],
  },
  {
    id: "prometheus",
    name: "Prometheus",
    description: "Metrics page for scraping",
    defaults: { port: 8081, measurement_metric_prefix: "ruuvi" },
    fields: [
      { key: "port", label: "Port", type: "number", required: true, hint: "Metrics are served at /metrics on this port." },
      { key: "measurement_metric_prefix", label: "Metric prefix", hint: "ruuvi gives ruuvi_temperature and so on." },
    ],
  },
];

/** A section without an explicit "enabled" counts as on, like in the gateway. */
export const isOn = (section?: OutputConfig) => section !== undefined && section.enabled !== false;

/** What the form edits: every field as text or a boolean. */
export type FormValues = Record<string, string | boolean>;

function read(section: OutputConfig, key: string): unknown {
  return key.split(".").reduce<unknown>((value, part) => (value as Record<string, unknown> | undefined)?.[part], section);
}

export function toForm(output: Output, section?: OutputConfig): FormValues {
  const source = section ?? output.defaults;
  return Object.fromEntries(
    output.fields.map((field) => {
      const value = read(source, field.key);
      if (field.type === "switch") return [field.key, value === true];
      if (field.type === "labels") {
        const labels = (value ?? {}) as Record<string, string>;
        return [field.key, Object.entries(labels).map(([name, text]) => `${name}=${text}`).join("\n")];
      }
      return [field.key, value === undefined || value === null || value === 0 ? "" : String(value)];
    }),
  );
}

const DURATION = /^(\d+(\.\d+)?(ms|s|m|h))+$/;

export function problemWith(field: Field, value: string | boolean): string | undefined {
  if (typeof value === "boolean") return undefined;
  const text = value.trim();
  if (!text) return field.required ? "This is needed." : undefined;
  if (field.type === "duration" && !DURATION.test(text)) return "Write a number and a unit, such as 30s, 5m or 1h.";
  if (field.type === "number" && !/^\d+$/.test(text)) return "Write a whole number.";
  if (field.key === "port" && (Number(text) < 1 || Number(text) > 65535)) return "Ports go from 1 to 65535.";
  if (field.type === "labels" && text.split("\n").some((line) => !/^[^=]+=.+$/.test(line.trim()))) {
    return "Write one name=value per line.";
  }
  return undefined;
}

/** Applies the form on top of the section, keeping settings the form doesn't show. */
export function fromForm(output: Output, section: OutputConfig | undefined, form: FormValues): OutputConfig {
  const result = structuredClone(section ?? {}) as Record<string, unknown>;
  for (const field of output.fields) {
    const raw = form[field.key];
    const text = typeof raw === "string" ? raw.trim() : "";
    let value: unknown = typeof raw === "boolean" ? raw : field.type === "password" ? raw : text;
    if (field.type === "number") value = text ? Number(text) : undefined;
    if (field.type === "duration") value = text || undefined;
    if (field.type === "labels") {
      value = Object.fromEntries(
        text.split("\n").filter(Boolean).map((line) => {
          const at = line.indexOf("=");
          return [line.slice(0, at).trim(), line.slice(at + 1).trim()];
        }),
      );
    }
    const [key, nested] = field.key.split(".");
    if (nested) result[key] = { ...(result[key] as object | undefined), [nested]: value };
    else result[key] = value;
  }
  return result;
}
