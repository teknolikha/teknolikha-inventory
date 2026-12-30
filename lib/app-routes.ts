// Web addresses for each menu, e.g. /items, /joborders/jo-001 or /invoices/tkn-inv-2026-0013.
export const VIEW_PATHS = {
  dashboard: "dashboard",
  customers: "customers",
  items: "items",
  quotes: "quotes",
  invoices: "invoices",
  jobOrders: "joborders",
  calendar: "calendar",
  production: "production",
  payments: "payments",
  inventory: "inventory",
  rewards: "rewards",
  expenses: "expenses",
  closing: "weekly-closing",
  payroll: "payroll",
  logs: "logs",
  reports: "reports",
  settings: "settings",
} as const;

export type AppView = keyof typeof VIEW_PATHS;
// ref is the record opened from the address: a job order (jo-001), invoice or quote number, lowercase.
export type AppRoute = { view: AppView; ref: string | null };

const ADMIN_ONLY: AppView[] = ["closing", "logs", "reports"];
const viewBySegment = new Map<string, AppView>(Object.entries(VIEW_PATHS).map(([view, segment]) => [segment, view as AppView]));
const DOCUMENT_NUMBER = /^[a-z0-9][a-z0-9-]{0,39}$/;
// Production cards open by their id, e.g. from a notification.
const REF_PATTERN: Partial<Record<AppView, RegExp>> = { jobOrders: /^jo-\d{1,9}$/, invoices: DOCUMENT_NUMBER, quotes: DOCUMENT_NUMBER, production: /^[0-9a-f-]{36}$/ };

// Returns null for an address the app does not know.
export function routeFromSegments(segments: string[]): AppRoute | null {
  const [first = "", second, ...rest] = segments.map(part => decodeURIComponent(part).toLowerCase());
  const view = viewBySegment.get(first);
  if (!view || rest.length) return null;
  if (second !== undefined && !REF_PATTERN[view]?.test(second)) return null;
  return { view, ref: second ?? null };
}

export function routeFromPathname(pathname: string, admin: boolean): AppRoute {
  const route = routeFromSegments(pathname.split("/").filter(Boolean)) ?? { view: "dashboard", ref: null };
  return !admin && ADMIN_ONLY.includes(route.view) ? { view: "dashboard", ref: null } : route;
}

export function pathForRoute(view: AppView, ref: string | null = null) {
  return "/" + VIEW_PATHS[view] + (ref && REF_PATTERN[view] ? "/" + ref.toLowerCase() : "");
}