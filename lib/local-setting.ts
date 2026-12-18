"use client";

import { useMemo, useSyncExternalStore } from "react";

// A view preference remembered in this browser only (localStorage), never saved to the database.
// parse turns the stored value back into a setting, or returns undefined when it is missing or no longer valid,
// so the fallback is used. Other tabs of the same browser follow along.

const listeners = new Set<() => void>();
function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener("storage", listener);
  return () => { listeners.delete(listener); window.removeEventListener("storage", listener); };
}
function read(key: string) {
  try { return window.localStorage.getItem(key); } catch { return null; }
}

export function useLocalSetting<T>(key: string, fallback: T, parse: (value: unknown) => T | undefined) {
  // The raw text is the snapshot: a plain string keeps React from re-rendering on every read.
  const raw = useSyncExternalStore(subscribe, () => read(key), () => null);
  const value = useMemo(() => {
    if (raw === null) return fallback;
    try { return parse(JSON.parse(raw)) ?? fallback; } catch { return fallback; }
    // fallback and parse are expected to be constants; only the stored text matters.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [raw]);
  const set = (next: T) => {
    try { window.localStorage.setItem(key, JSON.stringify(next)); } catch { /* private mode or full: keep it for this visit only */ }
    listeners.forEach(listener => listener());
  };
  return [value, set] as const;
}
