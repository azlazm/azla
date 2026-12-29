export type AttendanceRow = { display_name: string; role: string; status: string; joined_at: string | null; left_at: string | null };

// A leading =, +, - or @ would be run as a formula by spreadsheet apps.
const cell = (value: string) => `"${(/^[=+\-@\t\r]/.test(value) ? `'${value}` : value).replace(/"/g, '""')}"`;

export const toCsv = (rows: string[][]) => "\uFEFF" + rows.map((row) => row.map(cell).join(",")).join("\r\n");

const stamp = (date: Date) => date.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const escape = (text: string) => text.replace(/\\/g, "\\\\").replace(/\r?\n/g, "\\n").replace(/[,;]/g, "\\$&");

export function toIcs(event: { id: string; title: string; start: string; minutes: number; url: string }) {
  const start = new Date(event.start);
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//AZLA//EN", "BEGIN:VEVENT",
    `UID:${event.id}@azla`, `DTSTAMP:${stamp(new Date())}`, `DTSTART:${stamp(start)}`,
    `DTEND:${stamp(new Date(start.getTime() + event.minutes * 60000))}`,
    `SUMMARY:${escape(event.title)}`, `DESCRIPTION:${escape(event.url)}`, `URL:${event.url}`,
    "END:VEVENT", "END:VCALENDAR",
  ].join("\r\n");
}

export function download(name: string, data: Blob | string, type = "text/plain") {
  const url = URL.createObjectURL(typeof data === "string" ? new Blob([data], { type: `${type};charset=utf-8` }) : data);
  const link = document.createElement("a");
  link.href = url;
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 10000);
}
