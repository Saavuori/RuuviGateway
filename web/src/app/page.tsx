"use client";

import { useEffect } from "react";
import { Notices } from "@/components/Notices";
import { OutputsView } from "@/components/OutputsView";
import { SettingsView } from "@/components/SettingsView";
import { TagsView } from "@/components/TagsView";
import { TagView } from "@/components/TagView";
import { GatewayProvider } from "@/lib/gateway";
import { useRoute } from "@/lib/route";
import { useTheme } from "@/lib/storage";

const PAGES = [
  { page: "tags", label: "Tags" },
  { page: "outputs", label: "Outputs" },
  { page: "settings", label: "Settings" },
] as const;

export default function Home() {
  const route = useRoute();
  const [theme] = useTheme();
  const current = route.page === "tag" ? "tags" : route.page;
  const view = route.page === "tag" ? route.mac : route.page;

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
  }, [theme]);

  useEffect(() => {
    window.scrollTo(0, 0);
  }, [view]);

  return (
    <div className="mx-auto max-w-5xl px-4 pb-24 sm:px-8">
      <header className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 py-5 sm:py-8">
        <h1 className="font-semibold">Ruuvi Gateway</h1>
        <nav className="-mx-3 flex" aria-label="Main">
          {PAGES.map(({ page, label }) => (
            <a
              key={page}
              href={`#/${page}`}
              aria-current={page === current ? "page" : undefined}
              className="rounded-lg px-3 py-2 text-muted underline-offset-8 transition-colors hover:text-ink aria-[current]:text-ink aria-[current]:underline aria-[current]:decoration-accent aria-[current]:decoration-2"
            >
              {label}
            </a>
          ))}
        </nav>
      </header>
      <GatewayProvider>
        <Notices />
        <main>
          {route.page === "tags" && <TagsView />}
          {route.page === "tag" && <TagView key={route.mac} mac={route.mac} />}
          {route.page === "outputs" && <OutputsView />}
          {route.page === "settings" && <SettingsView />}
        </main>
      </GatewayProvider>
    </div>
  );
}
