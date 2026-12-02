// Public demonstration only: an in-memory copy of backend/app/charts.py, so the demo can show
// the Overview charts without a server. The staff app always uses the server's numbers.
import type { ExpiryRow, PaceRow, ProgramWeek, Runway, WeekSummary } from './api';

const DAY = 86_400_000;
const PACE_WINDOW_DAYS = 90;
const MIN_HISTORY_DAYS = 14;
const EXPIRY_WARNING_DAYS = 30;
const FAST_MARGIN = 10;
const SLOW_MARGIN = 20;
const WEEKS_COMPARED = 8;
const HIGH_WEEK_PERCENT = 125;
const LABELS = { cash: 'cash', credit: 'purchasing credit' } as const;

const toDay = (iso: string) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
const iso = (ms: number) => new Date(ms).toISOString().slice(0, 10);
const days = (from: string, to: string) => Math.round((toDay(to) - toDay(from)) / DAY);
const addDays = (from: string, n: number) => iso(toDay(from) + n * DAY);
const dollars = (cents: number) =>
  (cents < 0 ? '-$' : '$') +
  Math.floor(Math.abs(cents) / 100).toLocaleString('en-CA') +
  '.' +
  String(Math.abs(cents) % 100).padStart(2, '0');
const capital = (text: string) => text[0].toUpperCase() + text.slice(1);

export function runway(
  kind: 'cash' | 'credit',
  daily: Record<string, number>,
  available: number,
  expected: number,
  start: string | null,
  end: string | null,
  now: string,
): Runway {
  let total = 0;
  const points = Object.keys(daily)
    .sort()
    .map((date) => ({ date, spent_cents: (total += daily[date]) }));
  const base: Runway = {
    kind,
    available_cents: available,
    expected_cents: expected,
    spent_cents: total,
    points,
    projection: null,
    runs_out_on: null,
    status: '',
  };
  const word = LABELS[kind];
  if (!available && !total) return { ...base, status: `No ${word} recorded for this year.` };
  if (!start || !end) return { ...base, status: 'Set the academic year dates to see a projection.' };
  if (now < start) return { ...base, status: 'The academic year has not started yet.' };
  if (now >= end)
    return { ...base, status: `The year has ended with ${dollars(available - total)} of ${word} unspent.` };
  const elapsed = days(start, now) + 1;
  if (elapsed < MIN_HISTORY_DAYS || !total)
    return { ...base, status: 'A projection needs a few weeks of recorded spending.' };
  const window = Math.min(PACE_WINDOW_DAYS, elapsed);
  const windowStart = addDays(now, -(window - 1));
  const recent = Object.entries(daily)
    .filter(([date]) => date >= windowStart && date <= now)
    .reduce((sum, [, cents]) => sum + cents, 0);
  const projected = total + Math.floor((recent * days(now, end)) / window);
  const out: Runway = {
    ...base,
    projection: {
      from: now,
      to: end,
      start_cents: total,
      end_cents: projected,
      daily_cents: Math.floor(recent / window),
      window_days: window,
    },
  };
  const left = available - total;
  if (left <= 0)
    return {
      ...out,
      runs_out_on: now,
      status: `${capital(word)} is fully spent. Nothing is left to plan with.`,
    };
  if (!recent)
    return {
      ...out,
      status: `No ${word} spending in the last ${window} days, so ${dollars(left)} stays unspent at this pace.`,
    };
  if (projected > available) {
    const runsOut = addDays(now, Math.ceil((left * window) / recent));
    return {
      ...out,
      runs_out_on: runsOut,
      status: `At the pace of the last ${window} days, ${word} runs out around ${runsOut}, before the year ends on ${end}.`,
    };
  }
  return {
    ...out,
    status: `At the pace of the last ${window} days, about ${dollars(available - projected)} of ${word} is left on ${end}.`,
  };
}

export function expiryRows(
  sources: {
    id: number;
    name: string;
    kind: 'cash' | 'credit';
    expiry: string | null;
    capacity_cents: number;
    remaining_cents: number;
  }[],
  now: string,
): ExpiryRow[] {
  const order = { expired: 0, soon: 1, ok: 2, none: 3, done: 4 };
  return sources
    .filter((s) => s.capacity_cents > 0 || s.remaining_cents > 0)
    .map((s): ExpiryRow => {
      const left = s.expiry ? days(now, s.expiry) : null;
      let status: ExpiryRow['status'], note: string;
      if (left === null) [status, note] = ['none', 'No expiry date'];
      else if (left < 0)
        [status, note] =
          s.remaining_cents > 0 ? ['expired', `Expired ${-left} days ago`] : ['done', 'Expired, fully used'];
      else if (s.remaining_cents <= 0) [status, note] = ['done', 'Fully used'];
      else if (left <= EXPIRY_WARNING_DAYS)
        [status, note] = ['soon', left ? `Expires in ${left} days` : 'Expires today'];
      else [status, note] = ['ok', `Expires in ${left} days`];
      return { ...s, days_left: left, status, note };
    })
    .sort(
      (a, b) =>
        order[a.status] - order[b.status] ||
        (a.expiry ?? '9999').localeCompare(b.expiry ?? '9999') ||
        a.name.localeCompare(b.name),
    );
}

export function paceRows(
  programs: { code: string; name: string; allocated_cents: number; spent_cents: number }[],
  start: string | null,
  end: string | null,
  now: string,
): PaceRow[] {
  const total = start && end ? days(start, end) + 1 : 0;
  const elapsed = start && end ? (now < start ? 0 : Math.min(days(start, now) + 1, total)) : 0;
  return programs.map((p) => {
    const used = p.allocated_cents ? Math.floor((p.spent_cents * 100) / p.allocated_cents) : 0;
    const row = { ...p, used_percent: used, pace_cents: null, pace_percent: null };
    if (!total || !p.allocated_cents)
      return {
        ...row,
        status: 'unknown',
        note: total
          ? 'No budget allocated yet.'
          : 'Set the academic year dates to compare with the calendar.',
      };
    const pacePercent = Math.floor((elapsed * 100) / total);
    const paced = {
      ...row,
      pace_cents: Math.floor((p.allocated_cents * elapsed) / total),
      pace_percent: pacePercent,
    };
    const gap = used - pacePercent;
    const detail = `(${used}% used, ${pacePercent}% of the year gone)`;
    if (p.spent_cents > p.allocated_cents)
      return {
        ...paced,
        status: 'over',
        note: `Over budget by ${dollars(p.spent_cents - p.allocated_cents)}`,
      };
    if (gap > FAST_MARGIN)
      return { ...paced, status: 'fast', note: `Spending faster than the calendar ${detail}` };
    if (gap < -SLOW_MARGIN)
      return { ...paced, status: 'slow', note: `Spending slower than the calendar ${detail}` };
    return { ...paced, status: 'on_pace', note: `On pace ${detail}` };
  });
}

export function weekRows(daily: Record<string, number>, start: string | null, now: string): WeekSummary {
  const weekday = (new Date(toDay(now)).getUTCDay() + 6) % 7;
  const monday = addDays(now, -weekday);
  const sumBetween = (from: string, to: string) =>
    Object.entries(daily)
      .filter(([date]) => date >= from && date <= to)
      .reduce((sum, [, cents]) => sum + cents, 0);
  const weeks: WeekSummary['weeks'] = [];
  for (let back = WEEKS_COMPARED; back > 0; back--) {
    const first = addDays(monday, -7 * back);
    if (start && addDays(first, 6) < start) continue;
    weeks.push({ from: first, spent_cents: sumBetween(first, addDays(first, 6)) });
  }
  const thisWeek = sumBetween(monday, now);
  const average = weeks.length ? Math.floor(weeks.reduce((sum, w) => sum + w.spent_cents, 0) / weeks.length) : null;
  const base = { from: monday, to: now, spent_cents: thisWeek, weeks, average_cents: average };
  if (average === null)
    return {
      ...base,
      status: 'unknown',
      note: `${dollars(thisWeek)} spent so far this week. There are no full weeks to compare with yet.`,
    };
  const span = `the last ${weeks.length} full week${weeks.length !== 1 ? 's' : ''}`;
  return {
    ...base,
    status: average && thisWeek * 100 > average * HIGH_WEEK_PERCENT ? 'high' : 'usual',
    note: `${dollars(thisWeek)} spent so far this week. A typical week over ${span} was ${dollars(average)}.`,
  };
}

export function programWeeks(
  programs: { code: string; name: string; allocated_cents: number; spent_cents: number }[],
  dailyByProgram: Record<string, Record<string, number>>,
  start: string | null,
  end: string | null,
  now: string,
): ProgramWeek[] {
  const weeksLeft = end && now <= end ? Math.max(1, Math.ceil((days(now, end) + 1) / 7)) : null;
  const plural = (n: number) => `week${n !== 1 ? 's' : ''}`;
  return programs.map((p) => {
    const week = weekRows(dailyByProgram[p.code] ?? {}, start, now);
    const remaining = p.allocated_cents - p.spent_cents;
    const perWeek = weeksLeft ? Math.floor(Math.max(0, remaining) / weeksLeft) : null;
    const average = week.average_cents;
    const base = {
      code: p.code,
      name: p.name,
      spent_cents: week.spent_cents,
      average_cents: average,
      weeks: week.weeks,
      remaining_cents: remaining,
      weeks_left: weeksLeft,
      per_week_cents: perWeek,
    };
    if (remaining < 0) return { ...base, status: 'over', note: `Over budget by ${dollars(-remaining)}.` };
    if (perWeek !== null && average && average > perWeek)
      return {
        ...base,
        status: 'tight',
        note: `A typical week (${dollars(average)}) is more than the ${dollars(perWeek)} a week left for the ${weeksLeft} ${plural(weeksLeft!)} until the year ends.`,
      };
    if (week.status === 'high')
      return {
        ...base,
        status: 'high',
        note: `This week (${dollars(week.spent_cents)}) is higher than a typical week (${dollars(average!)}).`,
      };
    return {
      ...base,
      status: 'ok',
      note:
        perWeek !== null
          ? `${dollars(remaining)} left, about ${dollars(perWeek)} a week for the ${weeksLeft} ${plural(weeksLeft!)} left.`
          : `${dollars(remaining)} left.`,
    };
  });
}
