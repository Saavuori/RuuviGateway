"use client";

import { useCallback, useState, type ReactNode } from "react";

export function Switch({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: (checked: boolean) => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className="group relative inline-flex h-6 w-10 shrink-0 items-center rounded-full bg-control transition-colors before:absolute before:-inset-2.5 aria-checked:bg-accent disabled:opacity-50"
    >
      <span className="size-[18px] translate-x-[3px] rounded-full bg-panel transition-transform group-aria-checked:translate-x-[19px]" />
    </button>
  );
}

/** A small set of exclusive choices, all visible. */
export function Choice<T extends string | number>({
  label,
  options,
  value,
  onChange,
}: {
  label: string;
  options: readonly { value: T; label: string }[];
  value: T;
  onChange: (value: T) => void;
}) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-lg bg-line/60 p-0.5 text-sm">
      {options.map((option) => (
        <button
          key={option.value}
          type="button"
          aria-pressed={option.value === value}
          onClick={() => onChange(option.value)}
          className="min-h-8 rounded-md px-3 text-muted transition-colors hover:text-ink aria-pressed:bg-panel aria-pressed:text-ink"
        >
          {option.label}
        </button>
      ))}
    </div>
  );
}

/** One line of a settings list: what it is on the left, the control on the right. */
export function Row({ title, hint, children }: { title: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 py-4">
      <div className="min-w-0 flex-1 basis-56">
        <div className="font-medium">{title}</div>
        {hint && <div className="mt-0.5 max-w-prose text-sm text-muted">{hint}</div>}
      </div>
      {children}
    </div>
  );
}

export function Section({ title, action, children }: { title: string; action?: ReactNode; children: ReactNode }) {
  return (
    <section className="mt-12 first:mt-4">
      <div className="mb-3 flex min-h-9 flex-wrap items-center justify-between gap-3">
        <h2 className="text-xl font-semibold">{title}</h2>
        {action}
      </div>
      {children}
    </section>
  );
}

/** Width of an element, for drawing charts at their real size. */
export function useWidth(): [(element: Element | null) => (() => void) | undefined, number] {
  const [width, setWidth] = useState(0);
  const ref = useCallback((element: Element | null) => {
    if (!element) return;
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return [ref, width];
}
