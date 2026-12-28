"use client";

import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import * as api from "./api";
import type { Config, Status, Tag } from "./types";

const POLL_INTERVAL = 2500;

interface Question {
  title: string;
  body: string;
  action: string;
}

interface Gateway {
  config: Config;
  status: Status;
  version: string;
  tags: Tag[];
  /** Time of the latest answer, for showing ages. */
  now: number;
  /** Set while the gateway doesn't answer. */
  offline: boolean;
  restarting: boolean;
  nameOf: (mac: string) => string;
  isForwarded: (mac: string) => boolean;
  /** Runs a change and loads the config again. Resolves to whether it worked; failures are shown to the user. */
  change: (run: () => Promise<unknown>, done?: string) => Promise<boolean>;
  /** Changes the latest config on the gateway, rather than a possibly outdated copy of it. */
  changeConfig: (edit: (config: Config) => Config, done?: string) => Promise<boolean>;
  confirm: (question: Question) => Promise<boolean>;
  restart: () => Promise<void>;
}

const GatewayContext = createContext<Gateway | null>(null);

export function useGateway(): Gateway {
  const gateway = useContext(GatewayContext);
  if (!gateway) throw new Error("useGateway needs a GatewayProvider");
  return gateway;
}

export const forwardsAll = (config: Config) =>
  config.tag_filter ? config.tag_filter === "all" : !config.enabled_tags?.length;

const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const messageOf = (error: unknown) => (error instanceof Error ? error.message : String(error));

export function GatewayProvider({ children }: { children: ReactNode }) {
  const [config, setConfig] = useState<Config>();
  const [version, setVersion] = useState("");
  const [live, setLive] = useState<{ tags: Tag[]; status: Status; now: number }>();
  const [offline, setOffline] = useState(false);
  const [restarting, setRestarting] = useState(false);
  const [toast, setToast] = useState<{ text: string; failed?: boolean }>();
  const [question, setQuestion] = useState<Question & { answer: (yes: boolean) => void }>();
  const dialog = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    let stopped = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let startedAt = 0;

    async function poll() {
      clearTimeout(timer);
      try {
        const [tags, status] = await Promise.all([api.fetchTags(), api.fetchStatus()]);
        if (status.started_at !== startedAt) {
          // First answer, or the gateway has restarted in the meantime
          const [config, version] = await Promise.all([api.fetchConfig(), api.fetchVersion()]);
          if (stopped) return;
          setConfig(config);
          setVersion(version.version);
          startedAt = status.started_at;
        }
        if (stopped) return;
        setLive({ tags: tags.sort((a, b) => a.mac.localeCompare(b.mac)), status, now: Date.now() });
        setOffline(false);
      } catch {
        if (stopped) return;
        setOffline(true);
      }
      clearTimeout(timer);
      if (!document.hidden) timer = setTimeout(poll, POLL_INTERVAL);
    }

    const onVisible = () => {
      if (!document.hidden) poll();
    };
    poll();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(undefined), toast.failed ? 8000 : 3000);
    return () => clearTimeout(timer);
  }, [toast]);

  useEffect(() => {
    if (question) dialog.current?.showModal();
  }, [question]);

  const change = useCallback(async (run: () => Promise<unknown>, done?: string) => {
    try {
      await run();
      const [config, status] = await Promise.all([api.fetchConfig(), api.fetchStatus()]);
      setConfig(config);
      setLive((live) => live && { ...live, status });
      if (done) setToast({ text: done });
      return true;
    } catch (error) {
      setToast({ text: messageOf(error), failed: true });
      return false;
    }
  }, []);

  const changeConfig = useCallback(
    (edit: (config: Config) => Config, done?: string) =>
      change(async () => api.saveConfig(edit(await api.fetchConfig())), done),
    [change],
  );

  const confirm = useCallback(
    (question: Question) => new Promise<boolean>((answer) => setQuestion({ ...question, answer })),
    [],
  );

  const restart = useCallback(async () => {
    const yes = await confirm({
      title: "Restart the gateway?",
      body: "No readings are received while it restarts. That usually takes a few seconds.",
      action: "Restart",
    });
    if (!yes) return;
    setRestarting(true);
    try {
      const { started_at } = await api.fetchStatus();
      await api.restart();
      for (let i = 0; i < 40; i++) {
        await wait(1500);
        const status = await api.fetchStatus().catch(() => undefined);
        if (status && status.started_at !== started_at) {
          setToast({ text: "Gateway restarted" });
          return;
        }
      }
      setToast({
        text: "The gateway hasn't come back in a minute. If you changed its port, open this page on the new one.",
        failed: true,
      });
    } catch (error) {
      setToast({ text: messageOf(error), failed: true });
    } finally {
      setRestarting(false);
    }
  }, [confirm]);

  const value = useMemo<Gateway | null>(() => {
    if (!config || !live) return null;
    const all = forwardsAll(config);
    const selected = new Set(config.enabled_tags?.map((mac) => mac.toUpperCase()));
    const names = new Map(Object.entries(config.tag_names ?? {}).map(([mac, name]) => [mac.toUpperCase(), name]));
    return {
      config,
      version,
      ...live,
      offline,
      restarting,
      nameOf: (mac) => names.get(mac) || `Tag ${mac.slice(-5)}`,
      isForwarded: (mac) => all || selected.has(mac),
      change,
      changeConfig,
      confirm,
      restart,
    };
  }, [config, version, live, offline, restarting, change, changeConfig, confirm, restart]);

  const answer = (yes: boolean) => {
    question?.answer(yes);
    setQuestion(undefined);
  };

  return (
    <>
      {value ? (
        <GatewayContext value={value}>{children}</GatewayContext>
      ) : (
        <p className="p-10 text-center text-muted" role="status">
          {offline ? "The gateway doesn't answer. Trying again…" : "Connecting to the gateway…"}
        </p>
      )}

      {question && (
        <dialog
          ref={dialog}
          onClose={() => answer(false)}
          aria-labelledby="question"
          className="m-auto w-[min(26rem,calc(100%-2rem))] rounded-2xl bg-panel p-6 text-ink backdrop:bg-black/50"
        >
          <h2 id="question" className="text-lg font-semibold">
            {question.title}
          </h2>
          <p className="mt-2 text-muted">{question.body}</p>
          <div className="mt-6 flex justify-end gap-2">
            <button className="button" onClick={() => answer(false)}>
              Cancel
            </button>
            <button className="button button-primary" onClick={() => answer(true)}>
              {question.action}
            </button>
          </div>
        </dialog>
      )}

      <div role="status" className="pointer-events-none fixed inset-x-4 bottom-6 z-10 flex justify-center">
        {toast && (
          <p className={`toast max-w-lg rounded-xl px-4 py-2.5 shadow-lg ${toast.failed ? "bg-bad text-on-bad" : "bg-ink text-bg"}`}>
            {toast.text}
          </p>
        )}
      </div>
    </>
  );
}
