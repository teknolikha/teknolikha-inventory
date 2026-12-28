"use client";

import { useEffect, useEffectEvent } from "react";
import type { LiveVersion } from "../lib/live-version";

// Checks for changes made by anyone: every 5 seconds while the app is being used, every 20 when it is only being looked
// at, never while it is hidden, and at once when it is opened again.
const ACTIVE_EVERY = 5_000;
const IDLE_EVERY = 20_000;
const IDLE_AFTER = 2 * 60_000;

export function useLiveUpdates(onVersion: (version: LiveVersion) => Promise<void>) {
  const deliver = useEffectEvent(onVersion);
  useEffect(() => {
    let stopped = false, checking = false, failures = 0;
    let timer: ReturnType<typeof setTimeout>;
    let lastUsed = Date.now();
    const visible = () => document.visibilityState === "visible";
    function next() {
      clearTimeout(timer);
      if (stopped || !visible()) return;
      // Offline or signed out: try less and less often, up to once a minute.
      const wait = failures ? Math.min(60_000, ACTIVE_EVERY * 2 ** failures) : Date.now() - lastUsed > IDLE_AFTER ? IDLE_EVERY : ACTIVE_EVERY;
      timer = setTimeout(() => void check(), wait);
    }
    async function check() {
      if (checking || stopped) return;
      checking = true;
      clearTimeout(timer);
      try {
        const response = await fetch("/api/live", { cache: "no-store" });
        if (!response.ok) throw new Error("live " + response.status);
        const version = await response.json() as LiveVersion;
        if (!stopped) await deliver(version);
        failures = 0;
      } catch {
        failures += 1;
      } finally {
        checking = false;
        next();
      }
    }
    const back = () => { if (visible()) { lastUsed = Date.now(); void check(); } else clearTimeout(timer); };
    const used = () => {
      const wasIdle = Date.now() - lastUsed > IDLE_AFTER;
      lastUsed = Date.now();
      if (wasIdle) void check();
    };
    next();
    document.addEventListener("visibilitychange", back);
    window.addEventListener("online", back);
    window.addEventListener("pointerdown", used);
    window.addEventListener("keydown", used);
    return () => {
      stopped = true;
      clearTimeout(timer);
      document.removeEventListener("visibilitychange", back);
      window.removeEventListener("online", back);
      window.removeEventListener("pointerdown", used);
      window.removeEventListener("keydown", used);
    };
  }, []);
}
