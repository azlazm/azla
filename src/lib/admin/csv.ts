export const exportColumns = {
  payments: ["id", "approved_at", "email", "plan", "amount", "currency"],
  meetings: ["created_at", "status", "started_at", "minutes", "participants"],
  users: ["id", "registered_at", "state", "premium", "meetings_hosted"],
} as const;
export type ExportType = keyof typeof exportColumns;
export const isExportType = (value: unknown): value is ExportType => typeof value === "string" && Object.hasOwn(exportColumns, value);

function cell(value: unknown) {
  let text = value === null || value === undefined ? "" : String(value);
  // A spreadsheet would run a cell that starts like a formula.
  if (typeof value === "string" && /^[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return /[",\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** UTF-8 with a byte order mark, so that Excel reads names correctly. */
export function toCsv(columns: readonly string[], rows: Record<string, unknown>[], zone?: string) {
  // Time columns arrive already converted, so their headings say to which zone.
  const header = columns.map((c) => (zone && c.endsWith("_at") ? `${c} (${zone})` : c));
  return "\ufeff" + [header, ...rows.map((row) => columns.map((c) => row[c]))].map((line) => line.map(cell).join(",")).join("\r\n") + "\r\n";
}
