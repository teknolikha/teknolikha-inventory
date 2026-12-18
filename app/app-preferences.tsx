"use client";

import { useEffect, useState, useSyncExternalStore } from "react";
import { CheckCircle2, Download, Monitor, Moon, Share, Smartphone, Sun } from "lucide-react";
import { useLocalSetting } from "../lib/local-setting";

// Theme (Light / Dark / Auto) and "Install app", both kept on this device only.
// AppPreferencesSync runs on every page; AppearanceSettings is the Settings → Appearance tab.

export type Theme = "light" | "dark" | "system";
export const THEME_KEY = "teknolikha.theme";
const parseTheme = (value: unknown) => value === "light" || value === "dark" || value === "system" ? value : undefined;
const useTheme = () => useLocalSetting<Theme>(THEME_KEY, "light", parseTheme);

// Runs before the page paints, so a dark page never flashes white. Customer share pages stay light.
export const themeScript = `try{if(!location.pathname.startsWith("/share")){var t=JSON.parse(localStorage.getItem("${THEME_KEY}")||'"light"');if(t==="dark"||(t==="system"&&matchMedia("(prefers-color-scheme: dark)").matches))document.documentElement.classList.add("dark")}}catch(e){}`;

type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: "accepted" | "dismissed" }> };

// The browser offers installing once, early, often before Settings is opened, so the offer is kept here.
let installOffer: InstallPrompt | null = null;
let justInstalled = false;
const installListeners = new Set<() => void>();
const notifyInstall = () => installListeners.forEach(listener => listener());
const subscribeInstall = (listener: () => void) => { installListeners.add(listener); return () => { installListeners.delete(listener); }; };

export function AppPreferencesSync() {
  const [theme] = useTheme();

  // Apply the theme, and follow the phone or computer setting while on Auto.
  useEffect(() => {
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => document.documentElement.classList.toggle("dark", theme === "dark" || (theme === "system" && media.matches));
    apply();
    media.addEventListener("change", apply);
    return () => media.removeEventListener("change", apply);
  }, [theme]);

  useEffect(() => {
    const onOffer = (event: Event) => { event.preventDefault(); installOffer = event as InstallPrompt; notifyInstall(); };
    const onInstalled = () => { installOffer = null; justInstalled = true; notifyInstall(); };
    window.addEventListener("beforeinstallprompt", onOffer);
    window.addEventListener("appinstalled", onInstalled);
    // The service worker is only for the live site; in development it would get in the way of reloads.
    if ("serviceWorker" in navigator && process.env.NODE_ENV === "production") void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    return () => { window.removeEventListener("beforeinstallprompt", onOffer); window.removeEventListener("appinstalled", onInstalled); };
  }, []);
  return null;
}

// Fixed colours (not theme classes) so each preview looks the same in light and dark mode.
const THEMES: { value: Theme; label: string; note: string; icon: typeof Sun; preview: string; card: string }[] = [
  { value: "light", label: "Light", note: "Bright and clear, best in daylight", icon: Sun, preview: "bg-[#f8f7ff]", card: "bg-[#ffffff]" },
  { value: "dark", label: "Dark", note: "Easier on the eyes at night", icon: Moon, preview: "bg-[#0b1020]", card: "bg-[#151c30]" },
  { value: "system", label: "Auto", note: "Follows this phone or computer", icon: Monitor, preview: "bg-linear-to-r from-[#f8f7ff] from-50% to-[#0b1020] to-50%", card: "bg-linear-to-r from-[#ffffff] from-40% to-[#151c30] to-40%" },
];

export function AppearanceSettings() {
  const [theme, setTheme] = useTheme();
  const offer = useSyncExternalStore(subscribeInstall, () => installOffer, () => null);
  const installedNow = useSyncExternalStore(subscribeInstall, () => justInstalled, () => false);
  const [device, setDevice] = useState<{ standalone: boolean; apple: boolean } | null>(null);

  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches || (navigator as Navigator & { standalone?: boolean }).standalone === true;
    const apple = /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
    const timer = window.setTimeout(() => setDevice({ standalone, apple }), 0);
    return () => window.clearTimeout(timer);
  }, []);

  const install = async () => {
    if (!installOffer) return;
    const event = installOffer;
    await event.prompt();
    const { outcome } = await event.userChoice;
    installOffer = null;
    if (outcome === "accepted") justInstalled = true;
    notifyInstall();
  };

  const installed = installedNow || device?.standalone;
  return <div className="grid gap-4">
    <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-brand/12 sm:p-6">
      <h2 className="font-bold text-slate-900">Theme</h2>
      <p className="mt-1 text-sm text-slate-500">Saved on this device only. Each phone or computer keeps its own choice.</p>
      <div role="radiogroup" aria-label="Theme" className="mt-4 grid gap-3 sm:grid-cols-3">
        {THEMES.map(option => {
          const Icon = option.icon;
          const on = theme === option.value;
          return <button key={option.value} type="button" role="radio" aria-checked={on} onClick={() => setTheme(option.value)}
            className={`overflow-hidden rounded-xl text-left ring-1 transition ${on ? "ring-2 ring-brand" : "ring-slate-200 hover:ring-slate-300"}`}>
            <span className={`flex h-20 items-end gap-1.5 p-2.5 ${option.preview}`}>
              <span className="h-full w-6 rounded-md bg-linear-to-b from-[#6436e8] to-[#a64cf6]" />
              <span className={`grid h-full flex-1 content-start gap-1.5 rounded-md p-1.5 ring-1 ring-black/5 ${option.card}`}>
                <span className="h-1.5 w-2/3 rounded-full bg-[#a8b0c3]" /><span className="h-1.5 w-1/2 rounded-full bg-[#c4cad8]" />
              </span>
            </span>
            <span className="flex items-center gap-2 px-3 py-2.5">
              <Icon size={16} className={on ? "text-brand" : "text-slate-500"} />
              <span className="min-w-0"><strong className="block text-sm text-slate-900">{option.label}</strong><span className="block text-xs text-slate-500">{option.note}</span></span>
              {on && <CheckCircle2 size={18} className="ml-auto shrink-0 text-brand" />}
            </span>
          </button>;
        })}
      </div>
    </section>

    <section className="rounded-2xl bg-white p-5 shadow-sm ring-1 ring-brand/12 sm:p-6">
      <div className="flex flex-wrap items-start gap-4">
        {/* eslint-disable-next-line @next/next/no-img-element -- small static icon */}
        <img src="/icons/icon-192.png" alt="" className="h-14 w-14 rounded-2xl shadow-sm" />
        <div className="min-w-0 flex-1">
          <h2 className="font-bold text-slate-900">Install the app</h2>
          <p className="mt-1 text-sm text-slate-500">Put Teknolikha on your home screen or desktop. It opens full screen like a normal app, without the browser bar.</p>
        </div>
      </div>
      <div className="mt-4">
        {installed ? <p className="flex items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2.5 text-sm font-semibold text-emerald-700"><CheckCircle2 size={16} /> Installed on this device.</p>
          : offer ? <button type="button" onClick={() => void install()} className="inline-flex items-center gap-2 rounded-xl bg-linear-to-r from-brand to-brand-pink px-4 py-2.5 text-sm font-semibold text-white shadow-md shadow-brand/25 transition hover:brightness-105"><Download size={16} /> Install app</button>
          : device?.apple ? <ol className="grid gap-2 text-sm text-slate-700">
            <li className="flex items-center gap-2"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-tint text-xs font-bold text-brand">1</span>Open this page in <b>Safari</b>.</li>
            <li className="flex items-center gap-2"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-tint text-xs font-bold text-brand">2</span>Tap <Share size={15} className="text-brand" /> <b>Share</b>.</li>
            <li className="flex items-center gap-2"><span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-tint text-xs font-bold text-brand">3</span>Choose <b>Add to Home Screen</b>, then <b>Add</b>.</li>
          </ol>
          : <p className="flex items-start gap-2 rounded-xl bg-slate-50 px-3 py-2.5 text-sm text-slate-600"><Smartphone size={16} className="mt-0.5 shrink-0 text-slate-400" />
            <span>Open the live site in <b>Chrome</b> or <b>Edge</b> and the Install app button appears here. You can also use the browser menu (⋮) → <b>Install app</b> or <b>Add to Home screen</b>.</span></p>}
      </div>
    </section>
  </div>;
}
