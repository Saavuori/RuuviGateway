import { useSyncExternalStore } from "react";

const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener("storage", listener);
  };
}

/** A setting kept in this browser. Values outside `options` fall back to the first one. */
export function useStored<T extends string>(key: string, options: readonly T[]): [T, (value: T) => void] {
  const stored = useSyncExternalStore(
    subscribe,
    () => localStorage.getItem(key),
    () => null,
  );
  const value = options.find((option) => option === stored) ?? options[0];
  const set = (next: T) => {
    localStorage.setItem(key, next);
    listeners.forEach((listener) => listener());
  };
  return [value, set];
}

export const THEMES = ["system", "light", "dark"] as const;
export const TEMPERATURE_UNITS = ["C", "F", "K"] as const;
export const PRESSURE_UNITS = ["hPa", "mmHg", "inHg"] as const;

export interface Units {
  temperature: (typeof TEMPERATURE_UNITS)[number];
  pressure: (typeof PRESSURE_UNITS)[number];
}

export const useTheme = () => useStored("ruuvi-theme", THEMES);
export const useTemperatureUnit = () => useStored("ruuvi-temperature-unit", TEMPERATURE_UNITS);
export const usePressureUnit = () => useStored("ruuvi-pressure-unit", PRESSURE_UNITS);

export function useUnits(): Units {
  const [temperature] = useTemperatureUnit();
  const [pressure] = usePressureUnit();
  return { temperature, pressure };
}
