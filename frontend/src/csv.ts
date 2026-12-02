// CSV download for filtered lists. Text typed by staff or imported from workbooks is untrusted:
// a cell that starts with = + - @ or a tab/carriage return could run as a spreadsheet formula,
// so it gets a leading apostrophe. Numbers we calculate are written as plain numbers.

export type CsvCell = string | number | null | undefined;

export function csvCell(value: CsvCell): string {
  if (value === null || value === undefined) return '';
  if (typeof value === 'number') return Number.isFinite(value) ? String(value) : '';
  let text = value;
  if (/^[=+\-@\t\r]/.test(text)) text = "'" + text;
  return /[",\r\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text;
}

export function toCsv(header: string[], rows: CsvCell[][]): string {
  return [header, ...rows].map((row) => row.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

/** Dollars from integer cents, as a plain number for spreadsheets. */
export const csvDollars = (cents: number) => Math.round(cents) / 100;

export function downloadCsv(filename: string, header: string[], rows: CsvCell[][]) {
  // The byte-order mark helps Excel read accented supplier names correctly.
  const blob = new Blob(['﻿' + toCsv(header, rows)], { type: 'text/csv;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
