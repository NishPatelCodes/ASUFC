// Overview charts: money runway, grant and credit deadlines, and program pace.
// The server calculates every number; these components only draw them.
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Api, ExpiryRow, OverviewCharts, PaceRow, Runway, money } from './api';

const DAY = 86_400_000;
const KIND_NAME = { cash: 'Cash', credit: 'Purchasing credit' } as const;
const toMs = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
const isoOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const longDate = (iso: string) =>
  new Date(toMs(iso)).toLocaleDateString('en-CA', {
    timeZone: 'UTC',
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
const shortMonth = (ms: number) =>
  new Date(ms).toLocaleDateString('en-CA', { timeZone: 'UTC', month: 'short' });
const compact = (cents: number) => {
  const d = cents / 100;
  if (Math.abs(d) >= 1e6) return '$' + +(d / 1e6).toFixed(1) + 'M';
  if (Math.abs(d) >= 1e3) return '$' + +(d / 1e3).toFixed(1) + 'K';
  return '$' + Math.round(d);
};
/** A round step for about four gridlines, then the axis top as a whole number of steps. */
function niceScale(max: number) {
  const raw = Math.max(max, 100) / 4;
  const power = 10 ** Math.floor(Math.log10(raw));
  const step = [1, 2, 5, 10].map((m) => m * power).find((s) => s >= raw) ?? 10 * power;
  const top = step * Math.ceil(max / step || 1);
  return { top, ticks: Array.from({ length: Math.round(top / step) + 1 }, (_, i) => i * step) };
}
function monthStarts(from: number, to: number) {
  const out: number[] = [];
  const d = new Date(from);
  let ms = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1);
  if (ms < from) ms = Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1);
  while (ms <= to) {
    out.push(ms);
    const m = new Date(ms);
    ms = Date.UTC(m.getUTCFullYear(), m.getUTCMonth() + 1, 1);
  }
  return out;
}
function useWidth<T extends HTMLElement>() {
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(600);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    setWidth(el.clientWidth);
    const observer = new ResizeObserver(([entry]) => setWidth(entry.contentRect.width));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  return [ref, width] as const;
}

type IconName = 'alert' | 'clock' | 'check' | 'up' | 'down' | 'dash' | 'trend';
/** Small stroke icons, drawn at 14px in the text colour. */
export function Icon({ name }: { name: IconName }) {
  const paths: Record<IconName, React.ReactNode> = {
    alert: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7.5v5.5M12 16.5v.01" />
      </>
    ),
    clock: (
      <>
        <circle cx="12" cy="12" r="9" />
        <path d="M12 7v5l3 2" />
      </>
    ),
    check: <path d="M5 12.5l4.5 4.5L19 7.5" />,
    up: <path d="M7 17L17 7M9 7h8v8" />,
    down: <path d="M7 7l10 10M17 9v8H9" />,
    dash: <path d="M6 12h12" />,
    trend: <path d="M3 17l6-6 4 4 8-8M15 7h6v6" />,
  };
  return (
    <svg className="viz-icon" viewBox="0 0 24 24" aria-hidden="true">
      {paths[name]}
    </svg>
  );
}
type Tone = 'critical' | 'warning' | 'good' | 'neutral';
export function Badge({ tone, icon, children }: { tone: Tone; icon: IconName; children: React.ReactNode }) {
  return (
    <span className={'viz-badge ' + tone}>
      <Icon name={icon} />
      {children}
    </span>
  );
}
function Card({
  eyebrow,
  title,
  description,
  legend,
  footer,
  table,
  children,
  className = '',
}: {
  eyebrow: string;
  title: string;
  description: string;
  legend?: React.ReactNode;
  footer?: React.ReactNode;
  table?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section className={'viz-card ' + className}>
      <div className="viz-head">
        <div>
          <div className="viz-eyebrow">{eyebrow}</div>
          <h2 className="viz-title">{title}</h2>
        </div>
        {legend && <div className="viz-legend">{legend}</div>}
      </div>
      <div className="viz-body">
        <p className="viz-desc">{description}</p>
        {children}
      </div>
      {footer && <div className="viz-foot">{footer}</div>}
      {table && (
        <details className="viz-table">
          <summary>Show the numbers</summary>
          {table}
        </details>
      )}
    </section>
  );
}
function Key({
  kind,
  style,
  children,
}: {
  kind: string;
  style: 'line' | 'dash' | 'ref' | 'box' | 'tick';
  children: React.ReactNode;
}) {
  return (
    <span className="viz-key">
      <i className={'viz-swatch ' + style + ' ' + kind} aria-hidden="true" />
      {children}
    </span>
  );
}

// ---------- 1. Money runway ----------

/** A smooth line through the points that never overshoots (monotone cubic), so a running total never dips. */
function smoothPath(points: [number, number][]) {
  if (points.length < 3) return points.map(([px, py], i) => (i ? 'L' : 'M') + px + ',' + py).join('');
  const n = points.length;
  const dx = points.slice(1).map(([px], i) => px - points[i][0]);
  const slope = points.slice(1).map(([, py], i) => (py - points[i][1]) / (dx[i] || 1));
  const tangent = points.map((_, i) => {
    if (i === 0) return slope[0];
    if (i === n - 1) return slope[n - 2];
    return slope[i - 1] * slope[i] <= 0 ? 0 : (slope[i - 1] + slope[i]) / 2;
  });
  for (let i = 0; i < n - 1; i++) {
    if (!slope[i]) {
      tangent[i] = tangent[i + 1] = 0;
      continue;
    }
    const a = tangent[i] / slope[i],
      b = tangent[i + 1] / slope[i];
    const h = a * a + b * b;
    if (h > 9) {
      const t = 3 / Math.sqrt(h);
      tangent[i] = t * a * slope[i];
      tangent[i + 1] = t * b * slope[i];
    }
  }
  let d = `M${points[0][0]},${points[0][1]}`;
  for (let i = 0; i < n - 1; i++) {
    const [ax, ay] = points[i],
      [bx, by] = points[i + 1],
      third = dx[i] / 3;
    d += `C${ax + third},${ay + tangent[i] * third} ${bx - third},${by - tangent[i + 1] * third} ${bx},${by}`;
  }
  return d;
}

function spentOn(r: Runway, ms: number) {
  let value = 0;
  for (const p of r.points) {
    if (toMs(p.date) > ms) break;
    value = p.spent_cents;
  }
  return value;
}
export function RunwayChart({
  r,
  start,
  end,
  today,
}: {
  r: Runway;
  start: string | null;
  end: string | null;
  today: string;
}) {
  const [box, width] = useWidth<HTMLDivElement>();
  const [hover, setHover] = useState<number | null>(null);
  const now = toMs(today);
  const x0 = start ? toMs(start) : r.points.length ? toMs(r.points[0].date) : now - 30 * DAY;
  const x1 = end ? toMs(end) : now;
  const height = 250;
  const m = { top: 22, right: 50, bottom: 30, left: 16 };
  const w = Math.max(width - m.left - m.right, 60);
  const h = height - m.top - m.bottom;
  const peak = Math.max(r.available_cents, r.spent_cents, r.projection?.end_cents ?? 0);
  const { top, ticks } = niceScale(peak);
  const x = (ms: number) => m.left + ((Math.min(Math.max(ms, x0), x1) - x0) / Math.max(x1 - x0, DAY)) * w;
  const y = (cents: number) => m.top + h - (cents / top) * h;
  const last = Math.min(now, x1);
  // Running total of spending, drawn as a smooth line that only ever rises.
  const raw: [number, number][] = [[x(x0), y(0)]];
  let previous = 0;
  for (const p of r.points) {
    raw.push([x(toMs(p.date)), y(p.spent_cents)]);
    previous = p.spent_cents;
  }
  raw.push([x(last), y(previous)]);
  // Points on the same x (a purchase on the first day, or today) would divide by zero; keep the later one.
  const pts = raw.filter((pt, i) => i === raw.length - 1 || raw[i + 1][0] > pt[0]);
  const path = smoothPath(pts);
  const area = path + `L${x(last)},${y(0)}L${x(x0)},${y(0)}Z`;
  const gradient = 'viz-fade-' + r.kind;
  const p = r.projection;
  const months = monthStarts(x0, x1);
  const every = w / Math.max(months.length, 1) < 34 ? 3 : w / Math.max(months.length, 1) < 52 ? 2 : 1;
  const runsOut = r.runs_out_on && toMs(r.runs_out_on) <= x1 ? toMs(r.runs_out_on) : null;
  const valueAt = (ms: number) => {
    if (ms <= now || !p) return { value: spentOn(r, Math.min(ms, now)), projected: false };
    const share = (ms - toMs(p.from)) / Math.max(toMs(p.to) - toMs(p.from), DAY);
    return { value: Math.round(p.start_cents + (p.end_cents - p.start_cents) * share), projected: true };
  };
  const pick = (clientX: number) => {
    const rect = box.current!.getBoundingClientRect();
    const share = (clientX - rect.left - m.left) / w;
    if (share < 0 || share > 1) return setHover(null);
    setHover(Math.round((x0 + share * (x1 - x0)) / DAY) * DAY);
  };
  const reading = hover === null ? null : valueAt(hover);
  const label = KIND_NAME[r.kind];
  const monthEnds = months
    .map((start) => {
      const next = new Date(start);
      const endMs = Math.min(Date.UTC(next.getUTCFullYear(), next.getUTCMonth() + 1, 0), now);
      return {
        month: new Date(start).toLocaleDateString('en-CA', {
          timeZone: 'UTC',
          month: 'long',
          year: 'numeric',
        }),
        endMs,
      };
    })
    .filter((row) => row.endMs >= x0 && row.endMs <= now);
  return (
    <Card
      className={'runway ' + r.kind}
      eyebrow={label}
      title="Runway to year end"
      description="Spending so far this year, and where the recent pace leads by year end."
      legend={
        <>
          <Key kind={r.kind} style="line">
            Spent so far
          </Key>
          {p && (
            <Key kind={r.kind} style="dash">
              At recent pace
            </Key>
          )}
          <Key kind="ref" style="ref">
            Available
          </Key>
        </>
      }
      footer={
        <p className="viz-status">
          <Icon name={r.runs_out_on ? 'alert' : 'trend'} />
          <span>{r.status}</span>
        </p>
      }
      table={
        <table>
          <caption className="sr-only">{label} spending by month</caption>
          <thead>
            <tr>
              <th scope="col">Month</th>
              <th scope="col" className="num">
                Spent by month end
              </th>
            </tr>
          </thead>
          <tbody>
            {monthEnds.map((row) => (
              <tr key={row.month}>
                <td>{row.month}</td>
                <td className="num">{money(spentOn(r, row.endMs))}</td>
              </tr>
            ))}
            <tr>
              <td>Available this year</td>
              <td className="num">{money(r.available_cents)}</td>
            </tr>
            {!!r.expected_cents && (
              <tr>
                <td>Expected, not yet received</td>
                <td className="num">{money(r.expected_cents)}</td>
              </tr>
            )}
            {p && (
              <tr>
                <td>Spent by year end at recent pace</td>
                <td className="num">{money(p.end_cents)}</td>
              </tr>
            )}
          </tbody>
        </table>
      }
    >
      <div
        ref={box}
        className="viz-plot"
        tabIndex={0}
        role="img"
        aria-label={`${label} runway chart. ${money(r.spent_cents)} spent of ${money(r.available_cents)} available. ${r.status}`}
        onPointerMove={(e) => pick(e.clientX)}
        onPointerLeave={() => setHover(null)}
        onFocus={() => setHover(Math.min(now, x1))}
        onBlur={() => setHover(null)}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowLeft' && e.key !== 'ArrowRight') return;
          e.preventDefault();
          const step = (e.key === 'ArrowLeft' ? -7 : 7) * DAY;
          setHover((old) => Math.min(Math.max((old ?? now) + step, x0), x1));
        }}
      >
        <svg width={width} height={height} aria-hidden="true">
          {ticks.map((t) => (
            <g key={t}>
              <line className="viz-grid" x1={m.left} x2={m.left + w} y1={y(t)} y2={y(t)} />
              <text className="viz-tick" x={m.left + w + 10} y={y(t)} dy="0.32em" textAnchor="start">
                {compact(t)}
              </text>
            </g>
          ))}
          {months.map((ms, i) =>
            i % every ? null : (
              <text key={ms} className="viz-tick month" x={x(ms)} y={height - 6} textAnchor="middle">
                {shortMonth(ms).toUpperCase()}
              </text>
            ),
          )}
          <defs>
            <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
              <stop offset="0%" className={'viz-stop-top ' + r.kind} />
              <stop offset="100%" className={'viz-stop-bottom ' + r.kind} />
            </linearGradient>
          </defs>
          <path className={'viz-area ' + r.kind} d={area} fill={`url(#${gradient})`} />
          <path className={'viz-line ' + r.kind} d={path} />
          {p && (
            <line
              className={'viz-line projected ' + r.kind}
              x1={x(toMs(p.from))}
              y1={y(p.start_cents)}
              x2={x(toMs(p.to))}
              y2={y(p.end_cents)}
            />
          )}
          <line
            className="viz-ref"
            x1={m.left}
            x2={m.left + w}
            y1={y(r.available_cents)}
            y2={y(r.available_cents)}
          />
          <text className="viz-ref-label" x={m.left + 6} y={y(r.available_cents) - 6}>
            Available {money(r.available_cents)}
          </text>
          {now >= x0 && now <= x1 && (
            <g>
              <line className="viz-today" x1={x(now)} x2={x(now)} y1={m.top} y2={m.top + h} />
              <text className="viz-tick" x={x(now)} y={m.top - 6} textAnchor="middle">
                Today
              </text>
            </g>
          )}
          {runsOut !== null && (
            <g>
              <circle className={'viz-dot critical'} cx={x(runsOut)} cy={y(r.available_cents)} r={5} />
              <text
                className="viz-callout"
                x={x(runsOut)}
                y={y(r.available_cents) + 20}
                textAnchor={x(runsOut) > m.left + w - 90 ? 'end' : 'middle'}
              >
                Runs out ~{longDate(isoOf(runsOut)).replace(/, \d{4}$/, '')}
              </text>
            </g>
          )}
          {hover !== null && reading && (
            <g>
              <line
                className={'viz-cross ' + r.kind}
                x1={x(hover)}
                x2={x(hover)}
                y1={y(reading.value)}
                y2={m.top + h}
              />
              <circle className={'viz-dot ' + r.kind} cx={x(hover)} cy={y(reading.value)} r={6} />
            </g>
          )}
        </svg>
        {hover !== null && reading && (
          <div
            className="viz-tip"
            style={{
              left: Math.min(Math.max(x(hover), 90), Math.max(width - 90, 90)),
              top: Math.max(y(reading.value) - 14, 58),
            }}
          >
            <div className="viz-tip-date">
              {longDate(isoOf(hover))} · {reading.projected ? 'at recent pace' : 'spent so far'}
            </div>
            <strong>{money(reading.value)}</strong>
            <div className="viz-tip-date">of {money(r.available_cents)} available</div>
          </div>
        )}
      </div>
    </Card>
  );
}

// ---------- 2. Grant and credit deadlines ----------

const EXPIRY_BADGE: Record<ExpiryRow['status'], [Tone, IconName, string]> = {
  expired: ['critical', 'alert', 'Expired'],
  soon: ['warning', 'clock', 'Due soon'],
  ok: ['neutral', 'clock', 'On track'],
  none: ['neutral', 'dash', 'No deadline'],
  done: ['good', 'check', 'Used'],
};
export function ExpiryTimeline({
  rows,
  start,
  end,
  today,
}: {
  rows: ExpiryRow[];
  start: string | null;
  end: string | null;
  today: string;
}) {
  const dated = rows.filter((r) => r.expiry).map((r) => toMs(r.expiry!));
  const now = toMs(today);
  const x0 = start ? toMs(start) : Math.min(now, ...dated);
  const x1 = end ? toMs(end) : Math.max(now + 30 * DAY, ...dated);
  const pct = (ms: number) => ((Math.min(Math.max(ms, x0), x1) - x0) / Math.max(x1 - x0, DAY)) * 100;
  const months = monthStarts(x0, x1);
  const todayPct = now >= x0 && now <= x1 ? pct(now) : null;
  return (
    <Card
      className="expiry"
      eyebrow="Deadlines"
      title="Grant and credit deadlines"
      description="Each bar runs from the start of the year to the date that money must be spent by. Soonest first."
      legend={
        <>
          <Key kind="cash" style="box">
            Cash
          </Key>
          <Key kind="credit" style="box">
            Purchasing credit
          </Key>
        </>
      }
      table={
        <table>
          <thead>
            <tr>
              <th scope="col">Source</th>
              <th scope="col">Type</th>
              <th scope="col">Spend by</th>
              <th scope="col" className="num">
                Left
              </th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td>{r.name}</td>
                <td>{KIND_NAME[r.kind]}</td>
                <td>{r.expiry ? longDate(r.expiry) : 'No expiry'}</td>
                <td className="num">{money(r.remaining_cents)}</td>
                <td>{r.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      }
    >
      {rows.length ? (
        <div className="timeline">
          <div className="timeline-row axis" aria-hidden="true">
            <span />
            <div className="timeline-track bare">
              {months.map((ms, i) =>
                (months.length > 8 && i % 2) || (todayPct !== null && Math.abs(pct(ms) - todayPct) < 9) ? null : (
                  <span key={ms} className="timeline-month" style={{ left: pct(ms) + '%' }}>
                    {shortMonth(ms)}
                  </span>
                ),
              )}
              {todayPct !== null && (
                <span className="timeline-month today" style={{ left: todayPct + '%' }}>
                  Today
                </span>
              )}
            </div>
            <span />
          </div>
          {rows.map((r) => {
            const endPct = r.expiry ? pct(toMs(r.expiry)) : 100;
            const [tone, icon, label] = EXPIRY_BADGE[r.status];
            return (
              <div
                className={'timeline-row ' + r.status}
                key={r.id}
                tabIndex={0}
                aria-label={`${r.name}, ${KIND_NAME[r.kind]}. ${money(r.remaining_cents)} left. ${r.note}.`}
              >
                <div className="timeline-name">
                  <strong>{r.name}</strong>
                  <span>
                    {money(r.remaining_cents)} left of {money(r.capacity_cents)}
                  </span>
                </div>
                <div className="timeline-track">
                  <span
                    className={'timeline-bar ' + r.kind + (r.expiry ? '' : ' open')}
                    style={{ width: Math.max(endPct, 1) + '%' }}
                  />
                  {todayPct !== null && <span className="timeline-today" style={{ left: todayPct + '%' }} />}
                  <span className="timeline-end" style={{ left: endPct + '%' }}>
                    {r.expiry ? longDate(r.expiry).replace(/, \d{4}$/, '') : 'No expiry'}
                  </span>
                </div>
                <div className="timeline-status">
                  <Badge tone={tone} icon={icon}>
                    {label}
                  </Badge>
                  <span>{r.note}</span>
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="viz-empty">No funding recorded for this year.</p>
      )}
    </Card>
  );
}

// ---------- 3. Program pace ----------

const PACE_BADGE: Record<PaceRow['status'], [Tone, IconName, string]> = {
  over: ['critical', 'alert', 'Over budget'],
  fast: ['warning', 'up', 'Faster than the calendar'],
  slow: ['neutral', 'down', 'Slower than the calendar'],
  on_pace: ['good', 'check', 'On pace'],
  unknown: ['neutral', 'dash', 'No comparison'],
};
export function ProgramPace({ rows }: { rows: PaceRow[] }) {
  return (
    <Card
      className="pace"
      eyebrow="Budgets"
      title="Program budgets against the calendar"
      description="The bar shows how much of each budget is spent. The marker shows where spending would be today if it were spread evenly over the year."
      legend={
        <>
          <Key kind="cash" style="box">
            Spent
          </Key>
          <Key kind="ref" style="tick">
            Even pace today
          </Key>
        </>
      }
      table={
        <table>
          <thead>
            <tr>
              <th scope="col">Program</th>
              <th scope="col" className="num">
                Allocated
              </th>
              <th scope="col" className="num">
                Spent
              </th>
              <th scope="col" className="num">
                Even pace today
              </th>
              <th scope="col">Status</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.code}>
                <td>{r.name}</td>
                <td className="num">{money(r.allocated_cents)}</td>
                <td className="num">{money(r.spent_cents)}</td>
                <td className="num">{r.pace_cents === null ? 'Not available' : money(r.pace_cents)}</td>
                <td>{r.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      }
    >
      {rows.length ? (
        <ul className="pace-list">
          {rows.map((r) => {
            const [tone, icon, label] = PACE_BADGE[r.status];
            return (
              <li key={r.code} className={'pace-row ' + r.status}>
                <div className="pace-name">
                  <strong>{r.name}</strong>
                  <span>
                    {money(r.spent_cents)} of {money(r.allocated_cents)}
                  </span>
                </div>
                <div
                  className="pace-track"
                  role="meter"
                  aria-label={r.name + ' budget used'}
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.min(r.used_percent, 100)}
                  aria-valuetext={`${r.used_percent}% used. ${r.note}`}
                >
                  <span className="pace-fill" style={{ width: Math.min(r.used_percent, 100) + '%' }} />
                  {r.pace_percent !== null && (
                    <span className="pace-marker" style={{ left: r.pace_percent + '%' }} />
                  )}
                </div>
                <div className="pace-percent">{r.used_percent}%</div>
                <div className="pace-bottom">
                  <Badge tone={tone} icon={icon}>
                    {label}
                  </Badge>
                  <span>
                    {money(r.allocated_cents - r.spent_cents)} left
                    {r.pace_percent !== null ? ` · ${r.pace_percent}% of the year gone` : ''}
                  </span>
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="viz-empty">No budgets for this year yet.</p>
      )}
    </Card>
  );
}

// ---------- Loader ----------

/** Fetches the chart numbers for a year and keeps the last drawing on screen while it refreshes. */
export function useOverviewCharts(api: Api, year: string, refresh: unknown) {
  const [charts, setCharts] = useState<OverviewCharts | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError('');
    api<OverviewCharts>('/reports/overview-charts?year=' + encodeURIComponent(year))
      .then((result) => {
        if (active) setCharts(result);
      })
      .catch((failure: Error) => {
        if (active) setError(failure.message);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [api, year, refresh]);
  return { charts: charts && charts.year === year ? charts : null, error, loading };
}
