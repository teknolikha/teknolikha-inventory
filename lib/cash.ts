// GCash, cheque and bank transfer go to the business account, not the staff member's hands, so they are not cash on hand.
const NOT_IN_HAND = new Set(["gcash", "cheque", "bank transfer"]);
export function handCash(payment: { method: string }) {
  return !NOT_IN_HAND.has(payment.method.trim().toLowerCase());
}

// Weekly closing weeks run Sunday to Saturday and are named by their Saturday (YYYY-MM-DD).
export function addDays(day: string, days: number) {
  const date = new Date(day + "T00:00:00Z");
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}
const weekday = (day: string) => new Date(day + "T00:00:00Z").getUTCDay();
export const manilaDay = (now = new Date()) => now.toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
export const isSaturday = (day: string) => /^\d{4}-\d{2}-\d{2}$/.test(day) && weekday(day) === 6;
// The Saturday that ends the week a day belongs to, and the latest Saturday that has arrived.
export const weekEndOf = (day: string) => addDays(day, 6 - weekday(day));
export const latestSaturday = (day: string) => weekday(day) === 6 ? day : addDays(weekEndOf(day), -7);
