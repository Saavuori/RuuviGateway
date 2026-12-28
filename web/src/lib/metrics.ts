import type { Units } from "./storage";
import type { Tag } from "./types";

type Quantity = "temperature" | "pressure";

export interface Metric {
  key: keyof Tag & string;
  label: string;
  unit?: string;
  decimals: number;
  quantity?: Quantity;
}

/** Everything the gateway keeps history for, most interesting first. */
export const METRICS: Metric[] = [
  { key: "temperature", label: "Temperature", quantity: "temperature", decimals: 1 },
  { key: "humidity", label: "Humidity", unit: "%", decimals: 1 },
  { key: "pressure", label: "Pressure", quantity: "pressure", decimals: 1 },
  { key: "air_quality_index", label: "Air quality", unit: "/ 100", decimals: 0 },
  { key: "co2", label: "CO₂", unit: "ppm", decimals: 0 },
  { key: "pm2p5", label: "PM2.5", unit: "µg/m³", decimals: 1 },
  { key: "pm1p0", label: "PM1.0", unit: "µg/m³", decimals: 1 },
  { key: "pm4p0", label: "PM4.0", unit: "µg/m³", decimals: 1 },
  { key: "pm10p0", label: "PM10", unit: "µg/m³", decimals: 1 },
  { key: "voc", label: "VOC index", decimals: 0 },
  { key: "nox", label: "NOx index", decimals: 0 },
  { key: "illuminance", label: "Light", unit: "lx", decimals: 0 },
  { key: "sound_average", label: "Sound", unit: "dBA", decimals: 1 },
  { key: "dew_point", label: "Dew point", quantity: "temperature", decimals: 1 },
  { key: "absolute_humidity", label: "Absolute humidity", unit: "g/m³", decimals: 1 },
  { key: "acceleration_total", label: "Acceleration", unit: "g", decimals: 3 },
  { key: "battery_voltage", label: "Battery", unit: "V", decimals: 2 },
  { key: "rssi", label: "Signal", unit: "dBm", decimals: 0 },
];

/** Readings that are shown on the tag's page without history. */
export const DETAILS: Metric[] = [
  { key: "air_density", label: "Air density", unit: "kg/m³", decimals: 3 },
  { key: "equilibrium_vapor_pressure", label: "Vapor pressure", quantity: "pressure", decimals: 1 },
  { key: "sound_instant", label: "Sound, instant", unit: "dBA", decimals: 1 },
  { key: "sound_peak", label: "Sound, peak", unit: "dBA", decimals: 1 },
  { key: "movement_counter", label: "Movements", decimals: 0 },
  { key: "measurement_sequence_number", label: "Measurement number", decimals: 0 },
  { key: "tx_power", label: "Transmit power", unit: "dBm", decimals: 0 },
];

export const TEMPERATURE = METRICS[0];

export function unitOf(metric: Metric, units: Units): string {
  if (metric.quantity === "temperature") return units.temperature === "K" ? "K" : `°${units.temperature}`;
  if (metric.quantity === "pressure") return units.pressure;
  return metric.unit ?? "";
}

/** Converts from the unit the gateway uses to the one shown. */
export function convert(metric: Metric, value: number, units: Units): number {
  if (metric.quantity === "temperature") {
    if (units.temperature === "F") return value * 1.8 + 32;
    if (units.temperature === "K") return value + 273.15;
  }
  if (metric.quantity === "pressure") {
    if (units.pressure === "mmHg") return value / 133.322;
    if (units.pressure === "inHg") return value / 3386.39;
    return value / 100;
  }
  return value;
}

export function decimalsOf(metric: Metric, units: Units): number {
  return metric.quantity === "pressure" && units.pressure === "inHg" ? 2 : metric.decimals;
}

export function formatNumber(value: number, decimals: number): string {
  const text = value.toFixed(decimals);
  // No "-0.0", and a real minus sign
  return (Number(text) === 0 ? text.replace("-", "") : text).replace("-", "−");
}

export function formatValue(metric: Metric, value: number, units: Units): string {
  return formatNumber(convert(metric, value, units), decimalsOf(metric, units));
}

export function readingOf(tag: Tag, metric: Metric): number | undefined {
  const value = tag[metric.key];
  return typeof value === "number" ? value : undefined;
}

/** Cold batteries sag, so the limit depends on the temperature. */
export function isBatteryLow(tag: Tag): boolean {
  if (!tag.battery_voltage) return false;
  const temperature = tag.temperature ?? 20;
  const limit = temperature <= -20 ? 2.0 : temperature < 0 ? 2.3 : 2.5;
  return tag.battery_voltage < limit;
}

const SILENT_AFTER = 10 * 60_000;
export const isSilent = (tag: Tag, now: number) => now - tag.last_seen > SILENT_AFTER;

export function formatDuration(ms: number): string {
  const seconds = Math.max(0, Math.round(ms / 1000));
  if (seconds < 60) return `${seconds} s`;
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} h ${minutes % 60} min`;
  return `${Math.floor(hours / 24)} d ${hours % 24} h`;
}
