import type { Config, Series, Status, Tag } from "./types";

// Paths are relative, so that the UI also works behind a proxy with a prefix.
async function request(path: string, init?: RequestInit): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(`api/${path}`, init);
  } catch {
    throw new Error("The gateway doesn't answer.");
  }
  if (!res.ok) {
    throw new Error((await res.text()).trim() || `The gateway answered with status ${res.status}.`);
  }
  return res;
}

const get = async <T>(path: string): Promise<T> => (await request(path)).json();

const post = (path: string, body?: unknown) =>
  request(path, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: body === undefined ? undefined : JSON.stringify(body),
  });

export const fetchTags = () => get<Tag[]>("tags");
export const fetchConfig = () => get<Config>("config");
export const fetchStatus = () => get<Status>("status");
export const fetchVersion = () => get<{ version: string }>("version");

export function fetchHistory(options: { mac?: string; fields?: string; hours?: number; points?: number }) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(options)) {
    if (value !== undefined) query.set(key, String(value));
  }
  return get<Record<string, Series>>(`history?${query}`);
}

export const saveConfig = (config: Config) => post("config", config);
export const setTagName = (mac: string, name: string) => post("tags/name", { mac, name });
export const setTagForwarded = (mac: string, enabled: boolean) => post("tags/enable", { mac, enabled });
export const setTagFilter = (mode: "all" | "selected") => post("tags/filter", { mode });
export const forgetTag = (mac: string) => request(`tags?mac=${encodeURIComponent(mac)}`, { method: "DELETE" });
export const restart = () => post("restart");
