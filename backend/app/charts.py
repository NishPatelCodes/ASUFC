"""Read-only numbers behind the Overview charts: money runway, grant expiry, program pace and weeks.

Every amount is integer cents and every projection is a plain straight-line calculation
from recorded, confirmed spending. Nothing here writes to the ledger.
"""
from datetime import date, timedelta

from .clock import today

KINDS = ("cash", "credit")
LABELS = {"cash": "cash", "credit": "purchasing credit"}
# Recent pace is measured over this many days, or the whole year so far if shorter.
PACE_WINDOW_DAYS = 90
# A projection needs at least this much history to be worth showing.
MIN_HISTORY_DAYS = 14
EXPIRY_WARNING_DAYS = 30
# Percentage points of the allocation a program may run ahead of or behind the calendar.
FAST_MARGIN = 10
# Weekly spending: compare this week with the average of the last full weeks of the year.
WEEKS_COMPARED = 8
HIGH_WEEK_PERCENT = 125
SLOW_MARGIN = 20


def money(cents):
    sign = "-" if cents < 0 else ""
    return f"{sign}${abs(cents) // 100:,}.{abs(cents) % 100:02d}"


def runway(kind, daily, available_cents, expected_cents, start, end, now):
    """Cumulative spending through the year with a straight-line projection to year end."""
    points, total = [], 0
    for day, cents in sorted(daily.items()):
        total += cents
        points.append({"date": day.isoformat(), "spent_cents": total})
    result = {
        "kind": kind,
        "available_cents": available_cents,
        "expected_cents": expected_cents,
        "spent_cents": total,
        "points": points,
        "projection": None,
        "runs_out_on": None,
    }
    label = LABELS[kind].capitalize()
    if not available_cents and not total:
        return result | {"status": f"No {LABELS[kind]} recorded for this year."}
    if not start or not end:
        return result | {"status": "Set the academic year dates to see a projection."}
    if now < start:
        return result | {"status": "The academic year has not started yet."}
    if now >= end:
        left = available_cents - total
        return result | {"status": f"The year has ended with {money(left)} of {LABELS[kind]} unspent."}
    elapsed = (now - start).days + 1
    if elapsed < MIN_HISTORY_DAYS or not total:
        return result | {"status": "A projection needs a few weeks of recorded spending."}
    window = min(PACE_WINDOW_DAYS, elapsed)
    window_start = now - timedelta(days=window - 1)
    recent = sum(cents for day, cents in daily.items() if window_start <= day <= now)
    remaining_days = (end - now).days
    projected = total + recent * remaining_days // window
    result["projection"] = {
        "from": now.isoformat(),
        "to": end.isoformat(),
        "start_cents": total,
        "end_cents": projected,
        "daily_cents": recent // window,
        "window_days": window,
    }
    left = available_cents - total
    if left <= 0:
        return result | {"runs_out_on": now.isoformat(),
                         "status": f"{label} is fully spent. Nothing is left to plan with."}
    if not recent:
        return result | {"status": f"No {LABELS[kind]} spending in the last {window} days, so {money(left)} stays unspent at this pace."}
    if projected > available_cents:
        days = -(-left * window // recent)  # ceiling division
        runs_out = now + timedelta(days=days)
        return result | {"runs_out_on": runs_out.isoformat(),
                         "status": f"At the pace of the last {window} days, {LABELS[kind]} runs out around {runs_out.isoformat()}, before the year ends on {end.isoformat()}."}
    return result | {"status": f"At the pace of the last {window} days, about {money(available_cents - projected)} of {LABELS[kind]} is left on {end.isoformat()}."}


def expiry_rows(sources, now):
    rows = []
    for source in sources:
        remaining = int(source["remaining_cents"])
        if int(source["capacity_cents"]) <= 0 and remaining <= 0:
            continue  # Nothing received yet, so there is nothing to spend before a deadline.
        expiry = source["expiry"]
        days = (expiry - now).days if expiry else None
        if expiry is None:
            status, note = "none", "No expiry date"
        elif days < 0:
            status, note = ("expired", f"Expired {-days} days ago") if remaining > 0 else ("done", "Expired, fully used")
        elif remaining <= 0:
            status, note = "done", "Fully used"
        elif days <= EXPIRY_WARNING_DAYS:
            status, note = "soon", f"Expires in {days} days" if days else "Expires today"
        else:
            status, note = "ok", f"Expires in {days} days"
        rows.append({
            "id": source["id"], "name": source["name"], "kind": source["kind"],
            "expiry": expiry.isoformat() if expiry else None, "days_left": days,
            "capacity_cents": int(source["capacity_cents"]), "remaining_cents": remaining,
            "status": status, "note": note,
        })
    order = {"expired": 0, "soon": 1, "ok": 2, "none": 3, "done": 4}
    return sorted(rows, key=lambda r: (order[r["status"]], r["expiry"] or "9999", r["name"]))


def pace_rows(programs, start, end, now):
    share = None
    if start and end:
        total_days = (end - start).days + 1
        elapsed = 0 if now < start else min((now - start).days + 1, total_days)
        share = (elapsed, total_days)
    rows = []
    for row in programs:
        allocated, spent = int(row["allocated_cents"]), int(row["spent_cents"])
        used = spent * 100 // allocated if allocated else 0
        out = {"code": row["program_code"], "name": row["name"], "allocated_cents": allocated,
               "spent_cents": spent, "used_percent": used, "pace_cents": None, "pace_percent": None}
        if share is None or not allocated:
            out |= {"status": "unknown", "note": "Set the academic year dates to compare with the calendar."
                    if share is None else "No budget allocated yet."}
        else:
            pace = allocated * share[0] // share[1]
            pace_percent = share[0] * 100 // share[1]
            out |= {"pace_cents": pace, "pace_percent": pace_percent}
            gap = used - pace_percent
            if spent > allocated:
                out |= {"status": "over", "note": f"Over budget by {money(spent - allocated)}"}
            elif gap > FAST_MARGIN:
                out |= {"status": "fast", "note": f"Spending faster than the calendar ({used}% used, {pace_percent}% of the year gone)"}
            elif gap < -SLOW_MARGIN:
                out |= {"status": "slow", "note": f"Spending slower than the calendar ({used}% used, {pace_percent}% of the year gone)"}
            else:
                out |= {"status": "on_pace", "note": f"On pace ({used}% used, {pace_percent}% of the year gone)"}
        rows.append(out)
    return rows


def week_rows(daily, start, now):
    """Spending this week (Monday to today) against the last full weeks.

    `daily` maps dates to cents spent from cash and credit together. Weeks before the academic
    year starts are left out of the average, so a new year is not compared with empty weeks.
    """
    monday = now - timedelta(days=now.weekday())
    weeks = []
    for back in range(WEEKS_COMPARED, 0, -1):
        first = monday - timedelta(days=7 * back)
        if start and first + timedelta(days=6) < start:
            continue
        spent = sum(cents for day, cents in daily.items() if first <= day <= first + timedelta(days=6))
        weeks.append({"from": first.isoformat(), "spent_cents": spent})
    this_week = sum(cents for day, cents in daily.items() if monday <= day <= now)
    average = sum(w["spent_cents"] for w in weeks) // len(weeks) if weeks else None
    if average is None:
        status, note = "unknown", f"{money(this_week)} spent so far this week. There are no full weeks to compare with yet."
    else:
        span = f"the last {len(weeks)} full week{'s' if len(weeks) != 1 else ''}"
        if average and this_week * 100 > average * HIGH_WEEK_PERCENT:
            status = "high"
        else:
            status = "usual"
        note = f"{money(this_week)} spent so far this week. A typical week over {span} was {money(average)}."
    return {"from": monday.isoformat(), "to": now.isoformat(), "spent_cents": this_week, "weeks": weeks,
            "average_cents": average, "status": status, "note": note}


def program_weeks(programs, daily_by_program, start, end, now):
    """Each program's spending this week, its typical week and what it can spend each week until the year ends.

    `programs` carries allocated and spent cents per program; `daily_by_program` maps a program code
    to {date: cents}. The weekly allowance divides what is left by the weeks left, rounded down.
    """
    weeks_left = None
    if end and now <= end:
        weeks_left = max(1, -(-((end - now).days + 1) // 7))
    rows = []
    for row in programs:
        code = row["program_code"]
        week = week_rows(daily_by_program.get(code, {}), start, now)
        remaining = int(row["allocated_cents"]) - int(row["spent_cents"])
        per_week = max(0, remaining) // weeks_left if weeks_left else None
        spent, average = week["spent_cents"], week["average_cents"]
        if remaining < 0:
            status, note = "over", f"Over budget by {money(-remaining)}."
        elif per_week is not None and average and average > per_week:
            status = "tight"
            note = (f"A typical week ({money(average)}) is more than the {money(per_week)} a week "
                    f"left for the {weeks_left} week{'s' if weeks_left != 1 else ''} until the year ends.")
        elif week["status"] == "high":
            status, note = "high", f"This week ({money(spent)}) is higher than a typical week ({money(average)})."
        else:
            status = "ok"
            note = (f"{money(remaining)} left, about {money(per_week)} a week for the {weeks_left} "
                    f"week{'s' if weeks_left != 1 else ''} left." if per_week is not None else f"{money(remaining)} left.")
        rows.append({"code": code, "name": row["name"], "spent_cents": spent, "average_cents": average,
                     "weeks": week["weeks"], "remaining_cents": remaining, "weeks_left": weeks_left,
                     "per_week_cents": per_week, "status": status, "note": note})
    return rows


def overview_charts(c, year, now):
    period = c.execute("SELECT starts_on,ends_on FROM academic_period WHERE academic_year=%s", (year,)).fetchone()
    start, end = (period["starts_on"], period["ends_on"]) if period else (None, None)
    daily = {kind: {} for kind in KINDS}
    for row in c.execute("""SELECT p.purchase_date AS day, f.kind, sum(a.cents) AS cents
        FROM active_allocation a JOIN purchase p ON p.id=a.purchase_id JOIN budget b ON b.id=a.budget_id
        JOIN funding f ON f.id=b.funding_id WHERE f.academic_year=%s AND a.cents>0
        GROUP BY p.purchase_date, f.kind""", (year,)):
        daily[row["kind"]][row["day"]] = int(row["cents"])
    totals = {row["kind"]: row for row in c.execute("""SELECT kind, sum(capacity_cents) AS available,
        COALESCE(sum(expected_cents-received_cents) FILTER (WHERE commitment='committed'),0) AS expected
        FROM funding_capacity WHERE academic_year=%s GROUP BY kind""", (year,))}
    sources = c.execute("""SELECT f.id,f.name,f.kind,f.expiry,f.capacity_cents,
        f.capacity_cents-COALESCE((SELECT sum(a.cents) FROM active_allocation a JOIN budget b ON b.id=a.budget_id
        WHERE b.funding_id=f.id),0) AS remaining_cents
        FROM funding_capacity f WHERE f.academic_year=%s ORDER BY f.id""", (year,)).fetchall()
    programs = c.execute("""SELECT b.program_code, p.name, sum(b.cents) AS allocated_cents,
        sum(COALESCE((SELECT sum(a.cents) FROM active_allocation a WHERE a.budget_id=b.id),0)) AS spent_cents
        FROM budget b JOIN funding f ON f.id=b.funding_id JOIN program p ON p.code=b.program_code
        WHERE f.academic_year=%s GROUP BY b.program_code, p.name ORDER BY p.name""", (year,)).fetchall()
    by_program = {}
    for row in c.execute("""SELECT p.purchase_date AS day, b.program_code, sum(a.cents) AS cents
        FROM active_allocation a JOIN purchase p ON p.id=a.purchase_id JOIN budget b ON b.id=a.budget_id
        JOIN funding f ON f.id=b.funding_id WHERE f.academic_year=%s AND a.cents>0
        GROUP BY p.purchase_date, b.program_code""", (year,)):
        by_program.setdefault(row["program_code"], {})[row["day"]] = int(row["cents"])
    return {
        "year": year,
        "today": now.isoformat(),
        "starts_on": start.isoformat() if start else None,
        "ends_on": end.isoformat() if end else None,
        "runway": [runway(kind, daily[kind], int(totals.get(kind, {}).get("available") or 0),
                          int(totals.get(kind, {}).get("expected") or 0), start, end, now) for kind in KINDS],
        "expiry": expiry_rows(sources, now),
        "pace": pace_rows(programs, start, end, now),
        "week": week_rows({day: daily["cash"].get(day, 0) + daily["credit"].get(day, 0)
                           for day in daily["cash"].keys() | daily["credit"].keys()}, start, now),
        "programs": program_weeks(programs, by_program, start, end, now),
    }


def register_charts(router, db, validate_year_label):
    @router.get("/reports/overview-charts")
    def chart_numbers(year: str):
        validate_year_label(year)
        with db() as c:
            c.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY")
            return overview_charts(c, year, today())
