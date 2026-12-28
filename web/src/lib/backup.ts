import type { Config } from "./types";

const snakeCase = (key: string) =>
  key
    .replace(/([a-z0-9])([A-Z])/g, "$1_$2")
    .replace(/([A-Z]+)([A-Z][a-z])/g, "$1_$2")
    .toLowerCase();

/** Reads an exported config, or throws an error that tells what is wrong with it. */
export function parseBackup(text: string): Config {
  let data: unknown;
  try {
    data = JSON.parse(text);
  } catch {
    throw new Error("That file isn't JSON. Choose a file that was exported from this page.");
  }
  if (typeof data !== "object" || data === null || !("logging" in data) || !("hci_index" in data)) {
    throw new Error("That file isn't a gateway configuration. Choose a file that was exported from this page.");
  }
  // Older versions exported these sections with keys such as MeasurementMetricPrefix
  const config: Record<string, unknown> = { ...data };
  for (const name of ["prometheus", "http_listener", "gateway_polling", "mqtt_listener", "processing"]) {
    const section = config[name];
    if (section && typeof section === "object") {
      config[name] = Object.fromEntries(Object.entries(section).map(([key, value]) => [snakeCase(key), value]));
    }
  }
  return config as unknown as Config;
}
