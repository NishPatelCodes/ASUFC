import { useState } from 'react';
import { cents, money, type Api, type ProgramWeek } from '../api';
import { Data, Save, field, Input, ProgramSelect, Panel, Form, Fold, programName, shortDate } from '../ui';
import type { Go } from '../shell';
import { useOverviewCharts } from '../charts';
import { Badge, type BadgeVariant } from '../components/ui/badge';
import { cn } from '../lib/utils';

const STATUS: Record<ProgramWeek['status'], [BadgeVariant, string]> = {
  ok: ['success', 'On track'],
  high: ['info', 'Busy week'],
  tight: ['warning', 'Spending too fast'],
  over: ['danger', 'Over budget'],
};

/** One program's week: what it spent, what a typical week is and what it can still spend each week. */
function ProgramCard({ row, onOpen }: { row: ProgramWeek; onOpen?: () => void }) {
  const [variant, label] = STATUS[row.status];
  const bars = [...row.weeks.map((w) => w.spent_cents), row.spent_cents];
  const max = Math.max(1, ...bars, row.per_week_cents ?? 0);
  return (
    <article className="grid gap-3 rounded-2xl border border-border bg-card p-4 shadow-xs">
      <header className="flex items-start justify-between gap-2">
        <h3 className="m-0 text-[15px] leading-5 font-semibold">{row.name}</h3>
        <Badge variant={variant}>{label}</Badge>
      </header>
      <dl className="m-0 grid grid-cols-3 gap-2">
        {[
          ['This week', money(row.spent_cents)],
          ['Typical week', row.average_cents === null ? '–' : money(row.average_cents)],
          ['Left', money(row.remaining_cents)],
        ].map(([term, value]) => (
          <div key={term}>
            <dt className="text-[11px] font-medium tracking-[0.02em] whitespace-nowrap text-[#86868b] uppercase">{term}</dt>
            <dd className="m-0 text-[15px] font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      {bars.length > 1 && (
        <div className="relative flex h-10 items-end gap-1" role="img" aria-label={row.note}>
          {row.per_week_cents !== null && row.per_week_cents > 0 && (
            <div
              aria-hidden
              title={`Weekly allowance ${money(row.per_week_cents)}`}
              className="pointer-events-none absolute inset-x-0 z-10 border-t border-dashed border-[#86868b]"
              style={{ bottom: Math.min(1, row.per_week_cents / max) * 40 }}
            />
          )}
          {bars.map((value, i) => (
            <div key={i} className="relative h-full flex-1 rounded-full bg-[#f3f3f8]">
              <div
                className={cn(
                  'absolute inset-x-0 bottom-0 rounded-full',
                  i === bars.length - 1 ? 'bg-cash' : 'bg-[#a7a1ff]',
                )}
                style={{ height: value ? Math.max(3, (value / max) * 40) : 0 }}
              />
            </div>
          ))}
        </div>
      )}
      <p className="m-0 text-[13px] text-muted-foreground">{row.note}</p>
      {onOpen && (
        <button type="button" className="secondary justify-self-start" onClick={onOpen}>
          See purchases
        </button>
      )}
    </article>
  );
}

export function ProgramWeeks({ api, year, data, go }: { api: Api; year: string; data: Data; go?: Go }) {
  const { charts, error, loading } = useOverviewCharts(api, year, data);
  const rows = charts?.programs ?? [];
  return (
    <Panel title="Programs this week">
      <p className="muted">
        Spending since Monday for each program, next to a typical week. The dashed line is what the program can
        spend each week for the rest of the year.
      </p>
      {error ? (
        <p role="alert" className="error">
          {error}
        </p>
      ) : !rows.length ? (
        <div className="empty">
          <p>{loading ? 'Loading program numbers…' : 'No program has a budget for this year yet.'}</p>
        </div>
      ) : (
        <div className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(290px,1fr))]">
          {rows.map((row) => (
            <ProgramCard key={row.code} row={row} onOpen={go && (() => go('History', { program: row.code }))} />
          ))}
        </div>
      )}
    </Panel>
  );
}

export function BudgetsPage({
  data,
  year,
  save,
  busy,
  api,
  go,
}: {
  data: Data;
  year: string;
  save: Save;
  busy: boolean;
  api: Api;
  go?: Go;
}) {
  const budgets = data.budgets.filter((b) => b.academic_year === year);
  const [fundingId, setFundingId] = useState('');
  // Soonest deadline first, so money that expires is budgeted before money that does not.
  const funding = data.funding
    .filter((f) => f.academic_year === year)
    .sort((a, b) => (a.expiry ?? '9999').localeCompare(b.expiry ?? '9999') || a.name.localeCompare(b.name));
  const chosen = funding.find((f) => String(f.id) === fundingId);
  return (
    <>
      <ProgramWeeks api={api} year={year} data={data} go={go} />
      <Panel title="Budget allocations">
        <div className="tablewrap">
          <table>
            <thead>
              <tr>
                <th>Program</th>
                <th>Funding</th>
                <th className="num">Budget</th>
                <th className="num">Spent</th>
                <th className="num">Left</th>
              </tr>
            </thead>
            <tbody>
              {budgets.map((b) => (
                <tr key={b.id}>
                  <td className="cell-strong">{programName(data.programs, b.program_code)}</td>
                  <td>
                    {b.funding_name}
                    <small>
                      {b.kind === 'cash' ? 'Cash' : 'Purchasing credit'}
                      {b.expiry && ' · expires ' + shortDate(b.expiry)}
                    </small>
                  </td>
                  <td className="num">{money(b.cents)}</td>
                  <td className="num">{money(b.cents - b.remaining)}</td>
                  <td className={'num cell-strong' + (b.remaining < 0 ? ' text-destructive' : '')}>
                    {money(b.remaining)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          {!budgets.length && (
            <div className="empty">
              <p>No budgets for this year yet. Give a program money from a funding source below.</p>
            </div>
          )}
        </div>
      </Panel>
      <Panel title="Allocate funding to a program">
        <Form
          busy={busy}
          button="Create budget allocation"
          onSubmit={async (f) =>
            save('/budgets', {
              funding_id: Number(field(f, 'funding')),
              program_code: field(f, 'program'),
              cents: cents(field(f, 'amount')),
            })
          }
        >
          <label>
            Funding source
            <select name="funding" required value={fundingId} onChange={(e) => setFundingId(e.target.value)}>
              <option value="">Select funding</option>
              {funding.map((f) => (
                <option key={f.id} value={f.id}>
                  {f.name} · {money(f.unallocated_cents)} unallocated
                  {f.expiry ? ' · expires ' + shortDate(f.expiry) : ''}
                </option>
              ))}
            </select>
          </label>
          {chosen && (
            <p className="muted">
              {money(chosen.unallocated_cents)} of {chosen.name} is not budgeted yet
              {chosen.expiry ? `. Spend it by ${shortDate(chosen.expiry)}.` : '.'}
            </p>
          )}
          <label>
            Program
            <ProgramSelect programs={data.programs} />
          </label>
          <Input name="amount" label="Budget amount (CAD)" type="number" />
        </Form>
      </Panel>
      <Fold title="Add a program or change a budget" hint="New programs and budget adjustments, with a reason">
        <div className="twocol">
          <Panel title="Add a program">
            <Form
              busy={busy}
              button="Add program"
              onSubmit={async (f) =>
                save('/programs', { code: field(f, 'code').toUpperCase(), name: field(f, 'name') })
              }
            >
              <Input name="code" label="Program code" />
              <Input name="name" label="Program name" />
            </Form>
          </Panel>
          <Panel title="Adjust an existing budget">
            <Form
              busy={busy}
              button="Save adjustment"
              onSubmit={async (f) =>
                save(
                  '/budgets/' + field(f, 'budget'),
                  { cents: cents(field(f, 'amount')), reason: field(f, 'reason') },
                  'PATCH',
                )
              }
            >
              <label>
                Budget
                <select name="budget" required>
                  <option value="">Select budget</option>
                  {budgets.map((b) => (
                    <option key={b.id} value={b.id}>
                      {programName(data.programs, b.program_code)} · {b.funding_name} · {money(b.cents)}
                    </option>
                  ))}
                </select>
              </label>
              <Input name="amount" label="New total budget (CAD)" type="number" />
              <Input name="reason" label="Reason for adjustment" />
            </Form>
          </Panel>
        </div>
      </Fold>
    </>
  );
}
