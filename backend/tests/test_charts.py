"""Checks for the Overview chart numbers: money runway, grant expiry and program pace.

The calculation tests need no database. The API test runs only against the disposable database
and uses fictional records.
"""
import os
from datetime import date

import pytest

from app.charts import expiry_rows, pace_rows, program_weeks, runway, week_rows

START, END = date(2026, 9, 1), date(2027, 8, 31)


def test_runway_projects_recent_pace_and_finds_run_out_date():
    # $100 a day for the first 30 days of the year against $10,000 available.
    daily = {date(2026, 9, d): 10_000 for d in range(1, 31)}
    result = runway("cash", daily, 1_000_000, 0, START, END, date(2026, 9, 30))
    assert result["spent_cents"] == 300_000
    assert result["points"][-1] == {"date": "2026-09-30", "spent_cents": 300_000}
    assert result["projection"]["daily_cents"] == 10_000
    # $7,000 left at $100 a day lasts 70 more days.
    assert result["runs_out_on"] == "2026-12-09"
    assert "runs out around 2026-12-09" in result["status"]


def test_runway_reports_money_left_when_pace_is_slow():
    daily = {date(2026, 9, 10): 5_000}
    result = runway("credit", daily, 1_000_000, 50_000, START, END, date(2026, 11, 23))
    assert result["runs_out_on"] is None
    assert result["projection"]["end_cents"] > 5_000
    assert "left on 2027-08-31" in result["status"]
    assert result["expected_cents"] == 50_000


def test_runway_needs_dates_and_history():
    assert runway("cash", {}, 0, 0, START, END, date(2026, 11, 1))["status"].startswith("No cash")
    assert "academic year dates" in runway("cash", {}, 100, 0, None, None, date(2026, 11, 1))["status"]
    early = runway("cash", {date(2026, 9, 2): 100}, 1_000, 0, START, END, date(2026, 9, 5))
    assert early["projection"] is None and "few weeks" in early["status"]
    ended = runway("cash", {date(2026, 9, 2): 100}, 1_000, 0, START, END, date(2027, 9, 5))
    assert ended["projection"] is None and "$9.00" in ended["status"]


def test_expiry_rows_flag_expired_and_soon_first():
    sources = [
        {"id": 1, "name": "No deadline", "kind": "cash", "expiry": None, "capacity_cents": 100, "remaining_cents": 100},
        {"id": 2, "name": "Later", "kind": "cash", "expiry": date(2027, 3, 31), "capacity_cents": 100, "remaining_cents": 50},
        {"id": 3, "name": "Soon", "kind": "credit", "expiry": date(2026, 12, 1), "capacity_cents": 100, "remaining_cents": 20},
        {"id": 4, "name": "Missed", "kind": "cash", "expiry": date(2026, 11, 1), "capacity_cents": 100, "remaining_cents": 10},
        {"id": 5, "name": "Spent", "kind": "cash", "expiry": date(2026, 11, 30), "capacity_cents": 100, "remaining_cents": 0},
        {"id": 6, "name": "Pledge", "kind": "cash", "expiry": date(2026, 12, 1), "capacity_cents": 0, "remaining_cents": 0},
    ]
    rows = expiry_rows(sources, date(2026, 11, 23))
    assert [r["name"] for r in rows] == ["Missed", "Soon", "Later", "No deadline", "Spent"]
    assert [r["status"] for r in rows] == ["expired", "soon", "ok", "none", "done"]
    assert rows[1]["note"] == "Expires in 8 days"


def test_pace_compares_spending_with_the_calendar():
    programs = [
        {"program_code": "A", "name": "Fast", "allocated_cents": 10_000, "spent_cents": 6_000},
        {"program_code": "B", "name": "Even", "allocated_cents": 10_000, "spent_cents": 2_500},
        {"program_code": "C", "name": "Slow", "allocated_cents": 10_000, "spent_cents": 0},
        {"program_code": "D", "name": "Over", "allocated_cents": 10_000, "spent_cents": 12_000},
    ]
    # 2026-11-30 is day 91 of 365, so 24% of the year has passed.
    rows = {r["code"]: r for r in pace_rows(programs, START, END, date(2026, 11, 30))}
    assert rows["A"]["pace_percent"] == 24 and rows["A"]["pace_cents"] == 2_493
    assert [rows[k]["status"] for k in "ABCD"] == ["fast", "on_pace", "slow", "over"]
    assert rows["D"]["note"] == "Over budget by $20.00"
    assert pace_rows(programs, None, None, date(2026, 11, 30))[0]["status"] == "unknown"


def test_week_compares_this_week_with_recent_full_weeks():
    # Thursday 2026-11-26; this week started Monday 2026-11-23.
    now = date(2026, 11, 26)
    daily = {date(2026, 11, 18): 30_000, date(2026, 11, 11): 10_000, date(2026, 11, 24): 50_000,
             date(2026, 11, 27): 99_999}
    result = week_rows(daily, START, now)
    assert result["from"] == "2026-11-23" and result["spent_cents"] == 50_000
    assert len(result["weeks"]) == 8 and result["weeks"][-1] == {"from": "2026-11-16", "spent_cents": 30_000}
    assert result["average_cents"] == 5_000 and result["status"] == "high"
    assert "$500.00 spent so far this week" in result["note"] and "$50.00" in result["note"]


def test_week_skips_weeks_before_the_year_starts():
    result = week_rows({date(2026, 9, 2): 1_000}, START, date(2026, 9, 3))
    assert result["weeks"] == [] and result["average_cents"] is None and result["status"] == "unknown"
    early = week_rows({date(2026, 9, 9): 2_000}, START, date(2026, 9, 17))
    assert [w["from"] for w in early["weeks"]] == ["2026-08-31", "2026-09-07"]
    assert early["average_cents"] == 1_000 and early["status"] == "usual"


def test_program_weeks_show_allowance_until_the_year_ends():
    now, end = date(2026, 11, 26), date(2026, 12, 23)  # 28 days left: 4 weeks
    programs = [
        {"program_code": "BRK", "name": "Breakfast", "allocated_cents": 100_000, "spent_cents": 60_000},
        {"program_code": "EVT", "name": "Events", "allocated_cents": 50_000, "spent_cents": 10_000},
        {"program_code": "OVR", "name": "Over", "allocated_cents": 1_000, "spent_cents": 1_500},
    ]
    daily = {"BRK": {date(2026, 11, 16): 16_000, date(2026, 11, 24): 2_000},
             "EVT": {date(2026, 11, 25): 9_000, date(2026, 11, 17): 1_000}}
    rows = {r["code"]: r for r in program_weeks(programs, daily, START, end, now)}
    brk = rows["BRK"]
    assert brk["remaining_cents"] == 40_000 and brk["weeks_left"] == 4 and brk["per_week_cents"] == 10_000
    assert brk["spent_cents"] == 2_000 and brk["average_cents"] == 2_000 and brk["status"] == "ok"
    evt = rows["EVT"]
    assert evt["average_cents"] == 125 and evt["status"] == "high" and "$90.00" in evt["note"]
    assert rows["OVR"]["status"] == "over" and rows["OVR"]["per_week_cents"] == 0
    tight = program_weeks([{"program_code": "BRK", "name": "B", "allocated_cents": 20_000, "spent_cents": 16_000}],
                          {"BRK": {date(2026, 11, 16): 16_000}}, START, end, now)[0]
    assert tight["per_week_cents"] == 1_000 and tight["status"] == "tight"
    ended = program_weeks(programs[:1], {}, START, date(2026, 11, 1), now)[0]
    assert ended["weeks_left"] is None and ended["per_week_cents"] is None and ended["note"] == "$400.00 left."


USER = os.environ.get("STAFF_USER", "teststaff")
PASSWORD = os.environ.get("STAFF_PASSWORD", "")


@pytest.fixture
def client():
    if os.getenv("ASUFC_TEST_DATABASE") != "1":
        pytest.skip("Requires disposable PostgreSQL database")
    from fastapi.testclient import TestClient
    from app.credentials import hash_password
    from app.main import app, db
    assert os.environ["PGDATABASE"] == "asufc_test"
    with TestClient(app) as client:
        with db() as conn:
            conn.execute("""TRUNCATE staff_session,staff_login_attempt,funding_transfer,semester,academic_period,
                purchase_correction,funding_receipt,audit_event,purchase_void,allocation,purchase,budget,funding,
                bank_statement,catalog_entry,purchase_intake RESTART IDENTITY CASCADE""")
            conn.execute("DELETE FROM staff_credential WHERE username<>%s", (USER,))
            conn.execute("UPDATE staff_credential SET password_hash=%s,role='admin',active=true WHERE username=%s",
                         (hash_password(PASSWORD), USER))
        client.headers["X-ASUFC-Request"] = "1"
        assert client.post("/auth/login", json={"username": USER, "password": PASSWORD}).status_code == 200
        yield client


def post(client, path, data):
    response = client.post(path, json=data)
    assert response.status_code == 201, response.text
    return response.json()


def test_overview_chart_numbers_match_the_ledger(client):
    assert client.get("/reports/overview-charts", params={"year": "2026-2027"}).status_code == 200
    post(client, "/academic-years", {"academic_year": "2026-2027", "starts_on": "2026-09-01", "ends_on": "2027-08-31"})
    source = post(client, "/funding", {"name": "Fictional chart grant", "academic_year": "2026-2027", "kind": "cash",
                                       "expected_cents": 60_000, "received_cents": 50_000, "expiry": "2027-03-31"})
    budget = post(client, "/budgets", {"funding_id": source["id"], "program_code": "ASUFCGR", "cents": 40_000})
    post(client, "/transactions", {"purchase_date": "2026-09-15", "supplier": "Fictional Grocer",
                                   "purchase_type": "Groceries", "cents": 12_345,
                                   "allocations": [{"budget_id": budget["id"], "cents": 12_345}]})
    data = client.get("/reports/overview-charts", params={"year": "2026-2027"}).json()
    cash = next(r for r in data["runway"] if r["kind"] == "cash")
    assert cash["available_cents"] == 50_000 and cash["expected_cents"] == 10_000
    assert cash["spent_cents"] == 12_345 and cash["points"] == [{"date": "2026-09-15", "spent_cents": 12_345}]
    # The runway total agrees with the dashboard's confirmed spending.
    dashboard = client.get("/dashboard", params={"year": "2026-2027"}).json()
    assert next(r for r in dashboard["funding"] if r["kind"] == "cash")["spent"] == cash["spent_cents"]
    assert data["expiry"][0]["remaining_cents"] == 50_000 - 12_345
    pace = data["pace"][0]
    assert pace["code"] == "ASUFCGR" and pace["allocated_cents"] == 40_000 and pace["spent_cents"] == 12_345
    assert data["week"]["average_cents"] is None or data["week"]["average_cents"] >= 0
    assert client.get("/reports/overview-charts", params={"year": "bad"}).status_code in (400, 422)
    client.post("/auth/logout")
    assert client.get("/reports/overview-charts", params={"year": "2026-2027"}).status_code == 401
