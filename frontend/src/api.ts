export type Program = { code: string; name: string };
export type FundingEligibility = {
  eligible_programs: string[];
  eligible_suppliers: string[];
  eligible_purchase_types: string[];
};
export type Funding = Partial<FundingEligibility> & {
  eligible_purchase_type: string | null;
  carry_eligible: boolean;
  carry_prohibited?: boolean;
  carried_in_cents: number;
  carried_out_cents: number;
  capacity_cents: number;
  organization: string;
  source_type: string;
  recurring: boolean;
  expected_date: string | null;
  notes: string;
  id: number;
  name: string;
  academic_year: string;
  kind: 'cash' | 'credit';
  expected_cents: number;
  received_cents: number;
  remaining_cents: number;
  unallocated_cents: number;
  expiry: string | null;
  eligible_program: string | null;
  eligible_supplier: string | null;
  returned_cents?: number;
  commitment?: 'committed' | 'unconfirmed';
};
export type Budget = {
  id: number;
  funding_id: number;
  funding_name: string;
  program_code: string;
  academic_year: string;
  kind: string;
  cents: number;
  remaining: number;
  expiry: string | null;
};
export type Transaction = {
  original_id: number | null;
  replacement_id: number | null;
  status: 'confirmed' | 'voided';
  refunded_cents?: number;
  refunds?: { id: number; refund_date: string; reason: string; actor: string; cents: number }[] | null;
  late_entry_reason?: string;
  void_reason: string | null;
  voided_at: string | null;
  id: number;
  purchase_date: string;
  supplier: string;
  purchase_type: string;
  description: string;
  cents: number;
  allocations: {
    budget_id: number;
    program: string;
    funding: string;
    kind: string;
    academic_year: string;
    cents: number;
  }[];
};
export type Dashboard = {
  funding: {
    kind: string;
    received: number;
    expected: number;
    spent: number;
    carried_in: number;
    carried_out: number;
    capacity: number;
    unconfirmed?: number;
    returned?: number;
  }[];
  programs: { program_code: string; allocated: number; spent: number }[];
  pending?: { count: number; cents: number };
};
export type Api = <T>(path: string, method?: string, body?: unknown, format?: 'blob') => Promise<T>;
export function makeApi(): Api {
  return async <T>(path: string, method = 'GET', body?: unknown, format?: 'blob'): Promise<T> => {
    let response: Response;
    try {
      response = await fetch('/api' + path, {
        method,
        headers: { 'X-ASUFC-Request': '1', 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        cache: 'no-store',
        credentials: 'same-origin',
      });
    } catch {
      throw new Error("Can't reach the finance server. Check the connection and try again.");
    }
    if (!response.ok) {
      const error = await response.json().catch(() => null);
      throw new Error(
        typeof error?.detail === 'string'
          ? error.detail
          : response.status === 401
            ? 'Staff session expired or invalid credentials'
            : response.status >= 500
              ? 'The server could not finish this (error ' + response.status + '). Try again in a moment.'
              : 'Request failed (' + response.status + ')',
      );
    }
    return (format === 'blob' ? response.blob() : response.json()) as Promise<T>;
  };
}
export function cents(value: string): number {
  if (!/^\d+(\.\d{1,2})?$/.test(value))
    throw new Error('Enter a valid dollar amount with at most two decimal places.');
  const [whole, fraction = ''] = value.split('.');
  const n = Number(whole) * 100 + Number(fraction.padEnd(2, '0'));
  if (!Number.isSafeInteger(n) || n > 1e12) throw new Error('Amount is too large.');
  return n;
}
export const money = (n: number) =>
  new Intl.NumberFormat('en-CA', { style: 'currency', currency: 'CAD' }).format(n / 100);

export type AuditEvent = {
  id: number;
  actor: string;
  action: string;
  entity: string;
  entity_id: number;
  details: unknown;
  created_at: string;
};

export async function downloadReport(api: Api, path: string, filename = 'asufc-spending.xlsx') {
  // Use the same authenticated request path, but request a binary response.
  const blob = await api<Blob>(path, 'GET', undefined, 'blob');
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export type FundingReceipt = {
  id: number;
  funding_id: number;
  cents: number;
  received_on: string | null;
  recorded_at: string;
  actor: string;
};

export type AcademicPeriod = {
  id: number;
  academic_year: string;
  starts_on: string;
  ends_on: string;
  semesters: { id: number; name: string; starts_on: string; ends_on: string }[];
};

export type FundingTransfer = {
  reversed: boolean;
  reversal_reason: string | null;
  id: number;
  source_id: number;
  destination_id: number;
  cents: number;
  reason: string;
  source_year: string;
  destination_year: string;
  funding_name: string;
  kind: string;
  created_at: string;
};

export async function fileBase64(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let raw = '';
  for (let i = 0; i < bytes.length; i += 8192) raw += String.fromCharCode(...bytes.subarray(i, i + 8192));
  return btoa(raw);
}

export type CatalogEntry = {
  id: number;
  kind: 'supplier' | 'purchase_type';
  name: string;
  purchase_count: number;
};
export type BankStatement = {
  id: number;
  statement_date: string;
  cents: number;
  note: string;
  actor: string;
  ledger_cash_cents: number;
  difference_cents: number;
  undated_received_cents: number;
  pending_count: number;
  pending_cents: number;
};
export type StaffAccount = { username: string; role: 'admin' | 'staff'; active: boolean; created_at: string };
export type Session = { username: string; role?: 'admin' | 'staff' };

/** Numbers behind the Overview charts, calculated on the server. */
export type RunwayPoint = { date: string; spent_cents: number };
export type Runway = {
  kind: 'cash' | 'credit';
  available_cents: number;
  expected_cents: number;
  spent_cents: number;
  points: RunwayPoint[];
  projection: {
    from: string;
    to: string;
    start_cents: number;
    end_cents: number;
    daily_cents: number;
    window_days: number;
  } | null;
  runs_out_on: string | null;
  status: string;
};
export type ExpiryRow = {
  id: number;
  name: string;
  kind: 'cash' | 'credit';
  expiry: string | null;
  days_left: number | null;
  capacity_cents: number;
  remaining_cents: number;
  status: 'expired' | 'soon' | 'ok' | 'none' | 'done';
  note: string;
};
export type PaceRow = {
  code: string;
  name: string;
  allocated_cents: number;
  spent_cents: number;
  used_percent: number;
  pace_cents: number | null;
  pace_percent: number | null;
  status: 'fast' | 'slow' | 'on_pace' | 'over' | 'unknown';
  note: string;
};
export type OverviewCharts = {
  year: string;
  today: string;
  starts_on: string | null;
  ends_on: string | null;
  runway: Runway[];
  expiry: ExpiryRow[];
  pace: PaceRow[];
  week: WeekSummary;
  programs?: ProgramWeek[];
};
export type ProgramWeek = {
  code: string;
  name: string;
  spent_cents: number;
  average_cents: number | null;
  weeks: { from: string; spent_cents: number }[];
  remaining_cents: number;
  weeks_left: number | null;
  per_week_cents: number | null;
  status: 'ok' | 'high' | 'tight' | 'over';
  note: string;
};
export type WeekSummary = {
  from: string;
  to: string;
  spent_cents: number;
  weeks: { from: string; spent_cents: number }[];
  average_cents: number | null;
  status: 'high' | 'usual' | 'unknown';
  note: string;
};
