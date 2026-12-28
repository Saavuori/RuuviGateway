import { useSyncExternalStore } from "react";

export type Route = { page: "tags" | "outputs" | "settings" } | { page: "tag"; mac: string };

function subscribe(listener: () => void) {
  window.addEventListener("hashchange", listener);
  return () => window.removeEventListener("hashchange", listener);
}

/** The UI is a single static page, so the view lives in the URL's hash. */
export function useRoute(): Route {
  const hash = useSyncExternalStore(
    subscribe,
    () => window.location.hash,
    () => "",
  );
  const [page, mac] = hash.replace(/^#\/?/, "").split("/");
  if (page === "tag" && mac) return { page, mac: decodeURIComponent(mac).toUpperCase() };
  if (page === "outputs" || page === "settings") return { page };
  return { page: "tags" };
}

export const tagHref = (mac: string) => `#/tag/${mac}`;
