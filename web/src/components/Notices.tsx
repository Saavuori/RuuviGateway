"use client";

import type { ReactNode } from "react";
import { useGateway } from "@/lib/gateway";
import { formatDuration } from "@/lib/metrics";
import { isOn, OUTPUTS } from "@/lib/outputs";

/** Things that need attention whichever page is open. */
export function Notices() {
  const { offline, restarting, status, config, now, restart } = useGateway();

  if (restarting) return <Notice>The gateway is restarting…</Notice>;
  if (offline) return <Notice>The gateway doesn&apos;t answer. The readings below are the last ones received.</Notice>;

  return (
    <>
      {status.restart_required && (
        <Notice
          action={
            <button className="button" onClick={restart}>
              Restart
            </button>
          }
        >
          Some saved settings take effect after a restart.
        </Notice>
      )}
      {OUTPUTS.map((output) => {
        const report = output.statusKey ? status.sinks[output.statusKey] : undefined;
        if (!report?.is_failing || !isOn(config[output.id])) return null;
        return (
          <Notice key={output.id}>
            {output.name} hasn&apos;t accepted readings for {formatDuration(now - Date.parse(report.failing_since))}.{" "}
            {report.buffer_size.toLocaleString("en")} are waiting to be sent
            {report.dropped > 0 && `, and ${report.dropped.toLocaleString("en")} no longer fit in memory`}.
          </Notice>
        );
      })}
    </>
  );
}

function Notice({ children, action }: { children: ReactNode; action?: ReactNode }) {
  return (
    <div role="status" className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-warn/10 px-4 py-3">
      <p className="min-w-0 flex-1 basis-60">{children}</p>
      {action}
    </div>
  );
}
