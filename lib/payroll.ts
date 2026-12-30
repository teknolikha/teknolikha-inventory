import { addDays, isSaturday, latestSaturday } from "./cash";

// Payroll rules shared by the page and the server. Pay covers the 1st to the 15th and the 16th to the end of the
// month. Payday is the 15th and the 30th (the last day of February); when that is a weekend or a public holiday,
// it moves back to the last working day before it. People paid weekly get Saturday to Friday every Friday, with the
// same rule for holidays. On-call staff have no payday: each payslip covers the dates they worked.

export const PAY_TYPES = { fixed: "Fixed salary", daily: "Per day", varies: "Amount changes" } as const;
export type PayType = keyof typeof PAY_TYPES;

export const SCHEDULES = { half: "Every 15th and 30th", weekly: "Every Friday", oncall: "Only when they work" } as const;
export type Schedule = keyof typeof SCHEDULES;
export type RegularSchedule = Exclude<Schedule, "oncall">;

export type PayrollStaff = { id: string; name: string; position: string; schedule: Schedule; userId: string | null; payType: PayType; rate: number; active: boolean; createdAt: string };
export type PayrollAdvance = { id: string; staffId: string; day: string; amount: number; note: string; createdBy: string };
export type Payslip = { id: string; staffId: string; staffName: string; position: string; schedule: Schedule; periodStart: string; periodEnd: string; payday: string; paidOn: string; payType: PayType;
  rate: number; days: number; basic: number; overtime: number; bonus: number; deductions: number; advance: number; net: number; note: string; createdBy: string };
export type PublicHoliday = { date: string; name: string };
export type PayrollData = { today: string; admin: boolean; holidays: PublicHoliday[]; staff: PayrollStaff[]; advances: PayrollAdvance[]; payslips: Payslip[]; accounts: { id: string; name: string }[] };

export type PayPeriod = { start: string; end: string; usual: string; payday: string; reason: string };

const lastOfMonth = (day: string) => {
  const [year, month] = day.split("-").map(Number);
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
};
export const periodStartOf = (day: string, schedule: RegularSchedule) => schedule === "weekly" ? latestSaturday(day) : day.slice(0, 8) + (Number(day.slice(8, 10)) <= 15 ? "01" : "16");
export const isPeriodStart = (day: string, schedule: RegularSchedule) => schedule === "weekly" ? isSaturday(day) : /^\d{4}-(0[1-9]|1[0-2])-(01|16)$/.test(day);

export function payPeriod(start: string, holidays: PublicHoliday[], schedule: RegularSchedule): PayPeriod {
  const month = start.slice(0, 8);
  const last = lastOfMonth(start);
  const first = start.endsWith("01");
  const end = schedule === "weekly" ? addDays(start, 6) : first ? month + "15" : last;
  const usual = schedule === "weekly" ? end : first ? month + "15" : last < month + "30" ? last : month + "30";
  const dayOff = (day: string) => {
    const holiday = holidays.find(entry => entry.date === day);
    if (holiday) return holiday.name;
    const weekday = new Date(day + "T00:00:00Z").getUTCDay();
    return weekday === 6 ? "a Saturday" : weekday === 0 ? "a Sunday" : "";
  };
  let payday = usual;
  while (dayOff(payday)) payday = addDays(payday, -1);
  return { start, end, usual, payday, reason: dayOff(usual) };
}

export const nextPeriod = (start: string, schedule: RegularSchedule) => addDays(payPeriod(start, [], schedule).end, 1);
export const periodDays = (period: { start: string; end: string }) => Math.round((Date.parse(period.end) - Date.parse(period.start)) / 86_400_000) + 1;
export const previousPeriod = (start: string, schedule: RegularSchedule) => periodStartOf(addDays(start, -1), schedule);

// Cash advances not yet taken from a payslip.
export const advanceBalance = (staffId: string, advances: { staffId: string; amount: number }[], payslips: { staffId: string; advance: number }[]) =>
  advances.filter(row => row.staffId === staffId).reduce((sum, row) => sum + row.amount, 0) - payslips.filter(row => row.staffId === staffId).reduce((sum, row) => sum + row.advance, 0);

export type PayEntry = { days: number; amount: number; overtime: number; bonus: number; deductions: number; advance: number };

// All money in centavos. `earned` is the salary cost; the advance was already given, so it only lowers what is handed over now.
export function computePay(staff: { payType: PayType; rate: number }, entry: PayEntry) {
  const basic = staff.payType === "fixed" ? staff.rate : staff.payType === "daily" ? Math.round(staff.rate * entry.days) : entry.amount;
  const earned = basic + entry.overtime + entry.bonus - entry.deductions;
  return { basic, earned, net: earned - entry.advance };
}

// Opens on the latest payday that someone has not been paid for yet, otherwise the period today is in.
export function openingPeriod(data: Pick<PayrollData, "today" | "holidays" | "staff" | "payslips">, schedule: RegularSchedule) {
  const current = periodStartOf(data.today, schedule);
  const before = payPeriod(previousPeriod(current, schedule), data.holidays, schedule);
  const waiting = data.staff.some(person => person.active && person.schedule === schedule && person.createdAt.slice(0, 10) <= before.end
    && !data.payslips.some(slip => slip.staffId === person.id && slip.periodEnd >= before.end));
  return waiting ? before.start : current;
}
