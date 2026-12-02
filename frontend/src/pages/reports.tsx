import { useState, useEffect } from 'react';
import { money, Api, AuditEvent, downloadReport, type Program } from '../api';
import { Data, Panel, CatalogSelect, programName, shortDate } from '../ui';

const ACTIONS: Record<string, string> = {
  'created purchase': 'Recorded a purchase',
  'voided purchase': 'Voided a purchase',
  'corrected purchase': 'Corrected a purchase',
  'refunded purchase': 'Recorded a refund',
  'imported purchase': 'Imported a purchase',
  'starter_purchase_confirmed purchase': 'Confirmed a pending purchase',
  'created funding': 'Added a funding source',
  'receipt_confirmed funding': 'Recorded money received',
  'award_changed funding': 'Changed an award amount',
  'expiry_changed funding': 'Changed a deadline',
  'restriction_changed funding': 'Changed spending rules',
  'commitment_changed funding': 'Changed a pledge status',
  'funds_returned funding': 'Returned money to a funder',
  'carried_forward funding': 'Carried money into a new year',
  'carry_permission_changed funding': 'Changed carry-forward permission',
  'transfer_reversed funding': 'Reversed a carry-forward',
  'created budget': 'Created a budget',
  'adjusted budget': 'Adjusted a budget',
  'program_created program': 'Added a program',
  'created academic_year': 'Added an academic year',
  'adjusted academic_year': 'Changed academic year dates',
  'starter_applied academic_year': 'Set up the starting records',
  'created semester': 'Added a semester',
  'adjusted semester': 'Changed semester dates',
  'bank_balance_recorded bank_statement': 'Recorded a bank balance',
  'catalog_added catalog_entry': 'Added a name to the list',
  'catalog_merged catalog_entry': 'Merged two names',
  'account_created staff_account': 'Added a staff account',
  'account_changed staff_account': 'Changed a staff account',
  'password_changed staff_account': 'Changed a password',
  'password_reset staff_account': 'Reset a password',
};
const humanize = (key: string) => {
  if (key === 'cents') return 'Amount';
  const text = key.replace(/_(cents|id|code)$/, '').replace(/_/g, ' ');
  return text[0].toUpperCase() + text.slice(1);
};
/** Up to five plain facts from an event's details: amounts as dollars, dates as "Nov 23, 2026", programs by name. */
export function auditFacts(details: unknown, programs: Program[]): string[] {
  if (!details || typeof details !== 'object' || Array.isArray(details)) return [];
  const facts: string[] = [];
  for (const [key, value] of Object.entries(details as Record<string, unknown>)) {
    if (value === null || value === '' || facts.length >= 5) continue;
    // Record numbers, people and timestamps are already in their own columns.
    if (['id', 'actor', 'created_at', 'recorded_at', 'updated_at'].includes(key)) continue;
    if (typeof value === 'number' && !/cents$/.test(key)) continue;
    if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}T/.test(value)) continue;
    let text: string;
    if (Array.isArray(value)) {
      if (!value.length || typeof value[0] === 'object') {
        if (value.length) facts.push(`${humanize(key)}: ${value.length}`);
        continue;
      }
      text = value.map((v) => (key.includes('program') ? programName(programs, String(v)) : String(v))).join(', ');
    } else if (typeof value === 'object') continue;
    else if (typeof value === 'number' && /cents$/.test(key)) text = money(value);
    else if (typeof value === 'boolean') text = value ? 'Yes' : 'No';
    else if (/program/.test(key)) text = programName(programs, String(value));
    else if (typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)) text = shortDate(value);
    else text = String(value);
    facts.push(`${humanize(key)}: ${text}`);
  }
  return facts;
}
const when = (iso: string) => {
  const d = new Date(iso);
  return (
    d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) +
    ' · ' +
    d.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })
  );
};
export function AuditLog({ events, programs = [] }: { events: AuditEvent[]; programs?: Program[] }) {
  const [query, setQuery] = useState('');
  const rows = events
    .map((e) => ({
      e,
      what: ACTIONS[e.action + ' ' + e.entity] ?? humanize(e.action) + ' · ' + e.entity.replace(/_/g, ' '),
      facts: auditFacts(e.details, programs),
    }))
    .filter(({ e, what, facts }) =>
      (what + ' ' + facts.join(' ') + ' ' + e.actor).toLowerCase().includes(query.toLowerCase()),
    );
  return (
    <Panel title="Activity log">
      <p className="muted">
        Every change to the money records, newest first (latest 500). Nothing here can be edited. Records made
        before tracking began may not appear.
      </p>
      <div className="filters">
        <label>
          Search
          <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Action, person, supplier…" />
        </label>
      </div>
      <div className="tablewrap">
        <table>
          <thead>
            <tr>
              <th>When</th>
              <th>Who</th>
              <th>What happened</th>
              <th>Record</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(({ e, what, facts }) => (
              <tr key={e.id}>
                <td className="whitespace-nowrap">
                  <time dateTime={e.created_at}>{when(e.created_at)}</time>
                </td>
                <td>{e.actor}</td>
                <td>
                  <span className="cell-strong">{what}</span>
                  {facts.length > 0 && <small>{facts.join(' · ')}</small>}
                  <details className="audit-raw">
                    <summary>Technical details</summary>
                    <pre>{JSON.stringify(e.details, null, 2)}</pre>
                  </details>
                </td>
                <td className="muted">#{e.entity_id}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && (
          <div className="empty">
            <p>{events.length ? 'No activity matches this search.' : 'No activity recorded yet.'}</p>
          </div>
        )}
      </div>
    </Panel>
  );
}
export type ReportRow = { label: string; cash_cents: number; credit_cents: number };
export type SpendingReport = {
  totals: { cash_cents: number; credit_cents: number };
  purchase_count: number;
  month: ReportRow[];
  program: ReportRow[];
  supplier: ReportRow[];
  funding: ReportRow[];
};
export function Reports({ api, year, data }: { api: Api; year: string; data: Data }) {
  const [start, setStart] = useState(''),
    [end, setEnd] = useState(''),
    [program, setProgram] = useState(''),
    [supplier, setSupplier] = useState(''),
    [funding, setFunding] = useState(''),
    [purchaseType, setPurchaseType] = useState('');
  const [exporting, setExporting] = useState(false),
    [exportError, setExportError] = useState('');
  const semesters = data.periods.find((period) => period.academic_year === year)?.semesters ?? [];
  const selectedSemester = semesters.find(
    (semester) => semester.starts_on === start && semester.ends_on === end,
  );
  const params = new URLSearchParams({ year });
  for (const [k, v] of Object.entries({
    start,
    end,
    program,
    supplier,
    funding_id: funding,
    purchase_type: purchaseType,
  }))
    if (v) params.set(k, v);
  const query = params.toString();
  const [report, setReport] = useState<SpendingReport | null>(null),
    [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    setReport(null);
    setError('');
    api<SpendingReport>('/reports/spending?' + query)
      .then((r) => {
        if (active) setReport(r);
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [api, query]);
  const table = (title: string, rows: ReportRow[]) => (
    <Panel title={title}>
      <div className="tablewrap">
        <table>
          <thead>
            <tr>
              <th>Group</th>
              <th className="num">Cash spent</th>
              <th className="num">Credit used</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.label}>
                <td>{programName(data.programs, r.label)}</td>
                <td className="num">{money(r.cash_cents)}</td>
                <td className="num">{money(r.credit_cents)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {!rows.length && <p>No matching spending.</p>}
      </div>
    </Panel>
  );
  return (
    <>
      <Panel title="Spending report filters">
        <label>
          Configured semester
          <select
            value={selectedSemester?.id ?? ''}
            onChange={(e) => {
              const semester = semesters.find((term) => String(term.id) === e.target.value);
              setStart(semester?.starts_on ?? '');
              setEnd(semester?.ends_on ?? '');
            }}
          >
            <option value="">Custom dates / entire year</option>
            {semesters.map((term) => (
              <option key={term.id} value={term.id}>
                {term.name}
              </option>
            ))}
          </select>
        </label>
        <p className="muted">
          Set From and To to include summer and between-term purchases within the selected academic year.
        </p>
        {(start || end) && (
          <button
            type="button"
            onClick={() => {
              setStart('');
              setEnd('');
            }}
          >
            Clear report dates
          </button>
        )}
        <div className="filters">
          <label>
            From
            <input type="date" value={start} onChange={(e) => setStart(e.target.value)} />
          </label>
          <label>
            To
            <input type="date" value={end} onChange={(e) => setEnd(e.target.value)} />
          </label>
          <label>
            Program
            <select value={program} onChange={(e) => setProgram(e.target.value)}>
              <option value="">All programs</option>
              {data.programs.map((p) => (
                <option key={p.code} value={p.code}>
                  {p.name}
                </option>
              ))}
            </select>
          </label>
          <CatalogSelect
            catalog={data.catalog}
            kind="supplier"
            label="Supplier"
            value={supplier}
            onChange={setSupplier}
          />
          <label>
            Funding source
            <select value={funding} onChange={(e) => setFunding(e.target.value)}>
              <option value="">All sources</option>
              {data.funding
                .filter((f) => f.academic_year === year)
                .map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.name}
                  </option>
                ))}
            </select>
          </label>
        </div>
        <CatalogSelect
          catalog={data.catalog}
          kind="purchase_type"
          label="Purchase type"
          value={purchaseType}
          onChange={setPurchaseType}
        />
        <button
          disabled={!report || exporting}
          onClick={async () => {
            setExporting(true);
            setExportError('');
            try {
              await downloadReport(api, '/reports/spending.xlsx?' + query);
            } catch (e) {
              setExportError((e as Error).message);
            } finally {
              setExporting(false);
            }
          }}
        >
          {exporting ? 'Exporting…' : 'Download Excel report'}
        </button>
        <button type="button" className="secondary" onClick={() => window.print()}>
          Print
        </button>
        {exportError && (
          <p role="alert" className="error">
            {exportError}
          </p>
        )}
        <p className="muted">
          Reports exclude voided purchases. Filtered totals reflect only matching allocations, not the entire
          purchase.
        </p>
      </Panel>
      {error ? (
        <p role="alert" className="error">
          {error}
        </p>
      ) : !report ? (
        <p>Loading report…</p>
      ) : (
        <>
          <div className="metrics">
            {[
              ['Cash spent', money(report.totals.cash_cents)],
              ['Credit used', money(report.totals.credit_cents)],
              ['Matching purchases', report.purchase_count],
            ].map(([k, v]) => (
              <article className="metric" key={k}>
                <span>{k}</span>
                <strong>{v}</strong>
              </article>
            ))}
          </div>
          <Panel title="Monthly spending trend">
            {report.month.length ? (
              report.month.map((r) => (
                <div className="barrow" key={r.label}>
                  <div>
                    <b>{r.label}</b>
                    <span>
                      {money(r.cash_cents)} cash · {money(r.credit_cents)} credit
                    </span>
                  </div>
                  <div
                    style={{
                      display: 'flex',
                      height: 12,
                      background: '#eee',
                      borderRadius: 6,
                      overflow: 'hidden',
                      gap: 0,
                    }}
                  >
                    <span
                      style={{
                        background: '#702d42',
                        width:
                          (100 * r.cash_cents) /
                            Math.max(1, ...report.month.map((x) => x.cash_cents + x.credit_cents)) +
                          '%',
                      }}
                    />
                    <span
                      style={{
                        background: '#487d70',
                        width:
                          (100 * r.credit_cents) /
                            Math.max(1, ...report.month.map((x) => x.cash_cents + x.credit_cents)) +
                          '%',
                      }}
                    />
                  </div>
                </div>
              ))
            ) : (
              <p>No spending in selected period.</p>
            )}
          </Panel>
          {table('Monthly spending', report.month)}
          {table('Program spending', report.program)}
          {table('Supplier spending', report.supplier)}
          {table('Funding source spending', report.funding)}
        </>
      )}
    </>
  );
}
