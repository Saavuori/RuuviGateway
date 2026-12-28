export interface Tag {
  mac: string;
  rssi: number;
  data_format: number;
  last_seen: number; // Unix timestamp in ms
  temperature?: number;
  humidity?: number;
  pressure?: number; // Pa
  battery_voltage?: number;
  tx_power?: number;
  movement_counter?: number;
  measurement_sequence_number?: number;
  pm1p0?: number;
  pm2p5?: number;
  pm4p0?: number;
  pm10p0?: number;
  co2?: number;
  voc?: number;
  nox?: number;
  illuminance?: number;
  sound_instant?: number;
  sound_average?: number;
  sound_peak?: number;
  air_quality_index?: number;
  acceleration_x?: number;
  acceleration_y?: number;
  acceleration_z?: number;
  acceleration_total?: number;
  acceleration_angle_from_x?: number;
  acceleration_angle_from_y?: number;
  acceleration_angle_from_z?: number;
  dew_point?: number;
  absolute_humidity?: number;
  equilibrium_vapor_pressure?: number; // Pa
  air_density?: number;
  calibration_in_progress?: boolean;
  button_pressed_on_boot?: boolean;
  rtc_on_boot?: boolean;
}

export type OutputId = "mqtt_publisher" | "influxdb_publisher" | "influxdb3_publisher" | "prometheus";

/** One output's section of the config. Its fields are described in outputs.ts. */
export interface OutputConfig {
  enabled?: boolean;
  [key: string]: unknown;
}

export interface Logging {
  type: string;
  level: string;
  timestamps?: boolean;
  with_caller?: boolean;
}

/** The parts of the config this UI knows. The rest is passed through as is. */
export interface Config extends Partial<Record<OutputId, OutputConfig>> {
  hci_index: number;
  all_advertisements: boolean;
  use_mock: boolean;
  http_listener?: { enabled?: boolean; port: number };
  logging: Logging;
  tag_names?: Record<string, string>;
  tag_filter?: "all" | "selected";
  enabled_tags?: string[];
}

export interface OutputStatus {
  is_failing: boolean;
  buffer_size: number;
  dropped: number;
  failing_since: string;
}

export interface Status {
  sinks: Record<string, OutputStatus>;
  started_at: number;
  restart_required: boolean;
}

/** Sample times, and the values of each measured field at those times. */
export type Series = { time: number[] } & Record<string, (number | null)[]>;
