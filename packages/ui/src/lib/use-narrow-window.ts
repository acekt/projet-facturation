"use client";

import * as React from "react";

/** Vrai quand la fenêtre est moins large que `maxWidth` pixels. Suit le redimensionnement ; faux sur le serveur. */
export function useNarrowWindow(maxWidth: number): boolean {
  const query = `(max-width: ${maxWidth - 1}px)`;
  const subscribe = React.useCallback(
    (onChange: () => void) => {
      if (typeof window.matchMedia !== "function") return () => {};
      const media = window.matchMedia(query);
      media.addEventListener?.("change", onChange);
      return () => media.removeEventListener?.("change", onChange);
    },
    [query]
  );
  return React.useSyncExternalStore(
    subscribe,
    () => typeof window.matchMedia === "function" && Boolean(window.matchMedia(query)?.matches),
    () => false
  );
}
