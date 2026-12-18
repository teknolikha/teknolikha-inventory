// Philippine holidays from Google's free public holiday calendar (no key needed). It lists about ten years,
// marking each day as a public holiday or an observance. Fetched at most once a day; if Google can't be
// reached the calendar simply shows no holidays.

const SOURCE = "https://calendar.google.com/calendar/ical/en.philippines%23holiday%40group.v.calendar.google.com/public/basic.ics";

export type Holiday = { date: string; name: string; observance: boolean };

const unescape = (text: string) => text.replace(/\\n/gi, " ").replace(/\\([,;\\])/g, "$1").trim();

export function parseHolidays(ics: string): Holiday[] {
  const text = ics.replace(/\r?\n[ \t]/g, ""); // join folded lines
  const holidays: Holiday[] = [];
  for (const block of text.split("BEGIN:VEVENT").slice(1)) {
    const start = /\nDTSTART;VALUE=DATE:(\d{4})(\d{2})(\d{2})/.exec(block);
    const name = /\nSUMMARY:(.*)/.exec(block)?.[1];
    if (!start || !name) continue;
    const description = /\nDESCRIPTION:(.*)/.exec(block)?.[1] ?? "";
    holidays.push({ date: `${start[1]}-${start[2]}-${start[3]}`, name: unescape(name), observance: /^Observance/i.test(description) });
  }
  return holidays.sort((a, b) => a.date.localeCompare(b.date) || Number(a.observance) - Number(b.observance));
}

export async function philippineHolidays(): Promise<Holiday[]> {
  try {
    const response = await fetch(SOURCE, { next: { revalidate: 86400 }, signal: AbortSignal.timeout(8000) });
    if (!response.ok) return [];
    return parseHolidays(await response.text());
  } catch (error) {
    console.error("Philippine holidays unavailable", error);
    return [];
  }
}
