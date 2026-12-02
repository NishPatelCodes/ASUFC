// Shortcuts for the purchase form, built only from purchases already in the ledger.
// They fill in the form; nothing is saved until staff review and confirm it.
import type { Budget, Transaction } from './api';

type Data = { budgets: Pick<Budget, 'id' | 'academic_year'>[]; transactions: Transaction[] };

export type Shortcut = {
  key: string;
  supplier: string;
  purchase_type: string;
  description: string;
  budgets: number[];
  count: number;
  /** The weekday (0 = Sunday) most of these purchases fall on, when there is a clear habit. */
  weekday: number | null;
  last: Transaction;
};

const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const weekdayName = (day: number) => WEEKDAYS[day];
const weekdayOf = (iso: string) => new Date(iso + 'T00:00:00').getDay();

/** Purchases in this year that can still be repeated: confirmed, with every budget still open in the year. */
export function repeatable(data: Data, year: string) {
  const open = new Set(data.budgets.filter((b) => b.academic_year === year).map((b) => b.id));
  return data.transactions
    .filter(
      (t) =>
        t.status === 'confirmed' &&
        t.allocations.length > 0 &&
        t.allocations.every((a) => a.academic_year === year && open.has(a.budget_id)),
    )
    .sort((a, b) => b.purchase_date.localeCompare(a.purchase_date) || b.id - a.id);
}

/** The most frequent supplier, type and budget combinations. Habits that match today come first. */
export function shortcuts(data: Data, year: string, today = new Date(), limit = 4): Shortcut[] {
  const groups = new Map<string, Transaction[]>();
  for (const t of repeatable(data, year)) {
    const budgets = t.allocations.map((a) => a.budget_id).sort((a, b) => a - b);
    const key = [t.supplier.trim().toLowerCase(), t.purchase_type.trim().toLowerCase(), budgets.join('+')].join('|');
    groups.set(key, [...(groups.get(key) || []), t]);
  }
  const rows = [...groups].map(([key, list]): Shortcut => {
    const days = new Map<number, number>();
    for (const t of list) days.set(weekdayOf(t.purchase_date), (days.get(weekdayOf(t.purchase_date)) || 0) + 1);
    const [day, hits] = [...days].sort((a, b) => b[1] - a[1])[0];
    const last = list[0];
    return {
      key,
      supplier: last.supplier,
      purchase_type: last.purchase_type,
      description: last.description,
      budgets: last.allocations.map((a) => a.budget_id),
      count: list.length,
      // A habit needs at least three purchases with most of them on the same weekday.
      weekday: list.length >= 3 && hits * 3 >= list.length * 2 ? day : null,
      last,
    };
  });
  const todayDay = today.getDay();
  return rows
    .filter((r) => r.count >= 2)
    .sort(
      (a, b) =>
        Number(b.weekday === todayDay) - Number(a.weekday === todayDay) ||
        b.count - a.count ||
        b.last.purchase_date.localeCompare(a.last.purchase_date),
    )
    .slice(0, limit);
}
