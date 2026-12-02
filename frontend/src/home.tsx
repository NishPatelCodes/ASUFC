// Home screen pieces that answer the lead's daily questions: what needs attention and how this week compares.
import { useState } from 'react';
import { AlertTriangle, CalendarClock, ChevronRight, CircleCheck, Clock, Gauge, TrendingUp, Wallet } from 'lucide-react';
import { money, type OverviewCharts, type WeekSummary } from './api';
import type { Data } from './ui';
import type { Go } from './shell';
import { Card, CardContent, CardDescription, CardEyebrow, CardHeader, CardTitle } from './components/ui/card';
import { Badge, type BadgeVariant } from './components/ui/badge';
import { cn } from './lib/utils';

type Item = {
  key: string;
  tone: 'danger' | 'warning' | 'info';
  icon: typeof Clock;
  title: string;
  detail: string;
  action: string;
  open: () => void;
};

const TONE: Record<Item['tone'], [BadgeVariant, string]> = {
  danger: ['danger', 'Act now'],
  warning: ['warning', 'Soon'],
  info: ['info', 'Check'],
};

const longDate = (iso: string) =>
  new Date(iso + 'T00:00:00').toLocaleDateString('en-CA', { month: 'short', day: 'numeric', year: 'numeric' });

/** Everything on one list, most urgent first, each with a button that goes to where it is fixed. */
export function attentionItems(data: Data, year: string, charts: OverviewCharts | null, go: Go): Item[] {
  const items: Item[] = [];
  const pending = data.dashboard.pending;
  if (pending && pending.count > 0)
    items.push({
      key: 'pending',
      tone: 'warning',
      icon: Clock,
      title: `${pending.count} pending ${pending.count === 1 ? 'purchase' : 'purchases'} to review`,
      detail: `${money(pending.cents)} from the imported workbook is not in the balances yet.`,
      action: 'Review',
      open: () => go('Transactions'),
    });
  for (const r of charts?.runway || [])
    if (r.runs_out_on && charts?.ends_on && r.runs_out_on < charts.ends_on)
      items.push({
        key: 'runway-' + r.kind,
        tone: r.runs_out_on <= charts.today ? 'danger' : 'warning',
        icon: TrendingUp,
        title:
          r.runs_out_on <= charts.today
            ? `${r.kind === 'cash' ? 'Cash' : 'Purchasing credit'} is fully spent`
            : `${r.kind === 'cash' ? 'Cash' : 'Purchasing credit'} may run out around ${longDate(r.runs_out_on)}`,
        detail: r.status,
        action: 'See funding',
        open: () => go('Funding & grants'),
      });
  for (const e of charts?.expiry || [])
    if (e.status === 'expired' || e.status === 'soon')
      items.push({
        key: 'expiry-' + e.id,
        tone: e.status === 'expired' ? 'danger' : 'warning',
        icon: CalendarClock,
        title: `${e.name}: ${e.note.toLowerCase()}`,
        detail: `${money(e.remaining_cents)} of ${money(e.capacity_cents)} is still unspent.`,
        action: 'See funding',
        open: () => go('Funding & grants'),
      });
  const expiring = new Set((charts?.expiry || []).filter((e) => e.status === 'expired' || e.status === 'soon').map((e) => e.id));
  for (const f of data.funding)
    if (
      f.academic_year === year &&
      !expiring.has(f.id) &&
      f.capacity_cents > 0 &&
      f.remaining_cents > 0 &&
      f.remaining_cents <= f.capacity_cents * 0.15
    )
      items.push({
        key: 'low-' + f.id,
        tone: 'info',
        icon: Wallet,
        title: `${f.name} is running low`,
        detail: `${money(f.remaining_cents)} left of ${money(f.capacity_cents)}.`,
        action: 'See funding',
        open: () => go('Funding & grants'),
      });
  for (const p of charts?.pace || [])
    if (p.status === 'over' || p.status === 'fast')
      items.push({
        key: 'pace-' + p.code,
        tone: p.status === 'over' ? 'danger' : 'info',
        icon: Gauge,
        title: p.status === 'over' ? `${p.name} is over budget` : `${p.name} is spending ahead of the calendar`,
        detail: p.note + '.',
        action: 'See purchases',
        open: () => go('History', { program: p.code }),
      });
  if (charts?.week.status === 'high')
    items.push({
      key: 'week',
      tone: 'info',
      icon: TrendingUp,
      title: 'Spending is higher than a typical week',
      detail: charts.week.note,
      action: 'See purchases',
      open: () => go('History'),
    });
  const rank = { danger: 0, warning: 1, info: 2 };
  return items.sort((a, b) => rank[a.tone] - rank[b.tone]);
}

export function NeedsAttention({ items, loading }: { items: Item[]; loading: boolean }) {
  return (
    <Card aria-labelledby="attention-title" role="region">
      <CardHeader className="flex-row items-end justify-between gap-3">
        <div>
          <CardEyebrow>Today</CardEyebrow>
          <CardTitle id="attention-title">Needs attention</CardTitle>
        </div>
        {items.length > 0 && <Badge variant="muted">{items.length}</Badge>}
      </CardHeader>
      <CardContent className="pt-2 pb-3">
        {items.length === 0 ? (
          <p className="m-0 flex items-center gap-2 py-2 text-sm text-muted-foreground">
            <CircleCheck aria-hidden className="size-4 text-success" />
            {loading ? 'Checking deadlines and budgets…' : 'Nothing needs attention right now.'}
          </p>
        ) : (
          <ul className="m-0 grid list-none divide-y divide-border p-0">
            {items.map((item) => {
              const [variant, label] = TONE[item.tone];
              const Icon = item.tone === 'danger' ? AlertTriangle : item.icon;
              return (
                <li key={item.key} className="flex items-start gap-3 py-3 first:pt-1 last:pb-1">
                  <Icon
                    aria-hidden
                    className={cn(
                      'mt-0.5 size-4 shrink-0',
                      item.tone === 'danger'
                        ? 'text-destructive'
                        : item.tone === 'warning'
                          ? 'text-warning'
                          : 'text-muted-foreground',
                    )}
                  />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-sm font-medium">{item.title}</span>
                      <Badge variant={variant}>{label}</Badge>
                    </div>
                    <p className="m-0 mt-0.5 text-[13px] text-muted-foreground">{item.detail}</p>
                  </div>
                  <button
                    type="button"
                    onClick={item.open}
                    className="inline-flex h-8 min-h-0 shrink-0 items-center gap-1 rounded-md border border-border bg-card px-2.5 py-0 text-[13px] font-medium text-foreground shadow-xs hover:bg-accent"
                  >
                    {item.action}
                    <ChevronRight aria-hidden className="size-3.5" />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

const weekLabel = (iso: string) =>
  new Date(iso + 'T00:00:00').toLocaleDateString('en-CA', { month: 'short', day: 'numeric' });

/** This week's spending next to the last full weeks, as small bars with the typical week marked. */
export function WeekCard({ week }: { week: WeekSummary | null }) {
  const [hover, setHover] = useState<number | null>(null);
  const bars = week ? [...week.weeks, { from: week.from, spent_cents: week.spent_cents }] : [];
  const max = Math.max(1, ...bars.map((b) => b.spent_cents), week?.average_cents ?? 0);
  const shown = hover === null ? null : bars[hover];
  const H = 84;
  return (
    <Card role="region" aria-labelledby="week-title" className="flex flex-col">
      <CardHeader>
        <CardEyebrow>Spending</CardEyebrow>
        <CardTitle id="week-title">This week</CardTitle>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-3">
        {!week ? (
          <p className="m-0 text-sm text-muted-foreground">Loading…</p>
        ) : (
          <>
            <div className="flex items-baseline gap-2">
              <span className="text-[28px] leading-[34px] font-bold tracking-[-0.022em] tabular-nums">
                {money(week.spent_cents)}
              </span>
              {week.status === 'high' && <Badge variant="warning">Higher than usual</Badge>}
            </div>
            <CardDescription>Cash and credit spent since Monday.</CardDescription>
            <p className="m-0 text-[13px] text-muted-foreground">
              {week.average_cents === null
                ? 'No full weeks to compare with yet.'
                : `Typical week: ${money(week.average_cents)} (last ${week.weeks.length} full weeks).`}
            </p>
            {bars.length > 1 && (
              <div className="mt-auto">
                <div
                  className="relative flex items-end gap-1"
                  style={{ height: H }}
                  role="img"
                  aria-label={week.note}
                  onMouseLeave={() => setHover(null)}
                >
                  {week.average_cents !== null && week.average_cents > 0 && (
                    <div
                      aria-hidden
                      className="pointer-events-none absolute inset-x-0 z-10 border-t border-dashed border-[#86868b]"
                      style={{ bottom: (week.average_cents / max) * H }}
                    />
                  )}
                  {bars.map((b, i) => {
                    const current = i === bars.length - 1;
                    return (
                      <div
                        key={b.from}
                        onMouseEnter={() => setHover(i)}
                        className="flex h-full flex-1 items-end"
                      >
                        <div className="relative mx-auto h-full w-2 rounded-full bg-[#ececf4]">
                          <div
                            className={cn(
                              'absolute inset-x-0 bottom-0 rounded-full',
                              current ? 'bg-cash' : 'bg-[#a7a1ff]',
                              hover === i && 'bg-cash',
                            )}
                            style={{ height: Math.max(4, (b.spent_cents / max) * H) }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>
                <div className="mt-2 flex justify-between text-[11px] tracking-[0.04em] text-[#86868b] uppercase tabular-nums">
                  {shown ? (
                    <span className="text-foreground">
                      Week of {weekLabel(shown.from)}: {money(shown.spent_cents)}
                    </span>
                  ) : (
                    <>
                      <span>{weekLabel(bars[0].from)}</span>
                      <span>This week</span>
                    </>
                  )}
                </div>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
