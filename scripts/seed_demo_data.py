"""Load a fictional 2026-27 demo ledger into a local development API.

Every name and amount here is invented. The script talks to the staff API like
the browser does, so all server-side checks apply. It refuses to run against a
ledger that already has funding, so it cannot mix demo data into real records.

Usage (from the repository root, with the dev stack running):
    python scripts/seed_demo_data.py
Optional: --api http://127.0.0.1:8000 (default). Reads STAFF_USER and
STAFF_PASSWORD from the environment, falling back to the repository's .env.
"""
import argparse
import json
import os
import sys
import urllib.error
import urllib.request
from http.cookiejar import CookieJar
from pathlib import Path

YEAR = "2026-2027"
ROOT = Path(__file__).resolve().parents[1]


def credentials():
    values = {}
    env_file = ROOT / ".env"
    if env_file.is_file():
        for line in env_file.read_text(encoding="utf-8").splitlines():
            if "=" in line and not line.lstrip().startswith("#"):
                key, value = line.split("=", 1)
                values[key.strip()] = value.strip()
    user = os.environ.get("STAFF_USER") or values.get("STAFF_USER", "staff")
    password = os.environ.get("STAFF_PASSWORD") or values.get("STAFF_PASSWORD", "")
    if not password:
        sys.exit("Set STAFF_PASSWORD or create .env first.")
    return user, password


class Api:
    def __init__(self, base):
        if not base.startswith(("http://127.0.0.1", "http://localhost")):
            sys.exit("Demo data is only loaded into a local development API.")
        self.base = base.rstrip("/")
        self.opener = urllib.request.build_opener(urllib.request.HTTPCookieProcessor(CookieJar()))

    def call(self, method, path, body=None):
        data = None if body is None else json.dumps(body).encode()
        request = urllib.request.Request(self.base + path, data=data, method=method, headers={
            "Content-Type": "application/json", "X-ASUFC-Request": "1"})
        try:
            with self.opener.open(request) as response:
                return json.loads(response.read() or b"null")
        except urllib.error.HTTPError as error:
            detail = error.read().decode(errors="replace")
            sys.exit(f"{method} {path} failed ({error.code}): {detail}")

    def post(self, path, body):
        return self.call("POST", path, body)


def dollars(value):
    return round(value * 100)


def main():
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--api", default="http://127.0.0.1:8000")
    args = parser.parse_args()
    api = Api(args.api)
    user, password = credentials()
    api.post("/auth/login", {"username": user, "password": password})
    if api.call("GET", "/funding"):
        sys.exit("This ledger already has funding. Demo data is only loaded into an empty ledger.")

    api.post("/academic-years", {"academic_year": YEAR, "starts_on": "2026-09-01", "ends_on": "2027-08-31"})
    for name, start, end in [("Fall", "2026-09-01", "2026-12-31"), ("Winter", "2027-01-01", "2027-04-30"),
                             ("Summer", "2027-05-01", "2027-08-31")]:
        api.post(f"/academic-years/{YEAR}/semesters", {"name": name, "starts_on": start, "ends_on": end})

    def funding(name, kind, award, received, **extra):
        return api.post("/funding", {"name": name, "academic_year": YEAR, "kind": kind,
                                     "expected_cents": dollars(award), "received_cents": dollars(received),
                                     "organization": "Fictional demo funder", "received_on": "2026-09-02" if received else None,
                                     **extra})["id"]

    sources = {
        "dining": funding("Demo Campus Dining Credit - Fall", "credit", 1500, 1500,
                          eligible_suppliers=["Demo Wholesale"], notes="Fictional credit held with the wholesaler"),
        "dining_winter": funding("Demo Campus Dining Credit - Winter", "credit", 1500, 0,
                                 eligible_suppliers=["Demo Wholesale"], expected_date="2027-01-10"),
        "market": funding("Demo Market Credits", "credit", 3000, 3000, eligible_suppliers=["Demo Farmers Market"]),
        "foundation": funding("Demo Community Foundation", "cash", 5000, 5000,
                              notes="Fictional grant; unused funds must be returned", carry_status="prohibited"),
        "breakfast": funding("Demo Breakfast Donation", "cash", 10000, 10000,
                             eligible_programs=["ASUFCFSBP"], auto_budget=True),
        "provincial": funding("Demo Provincial Food Fund", "cash", 10000, 10000, expiry="2027-03-31",
                              eligible_purchase_types=["Groceries"], notes="Fictional: direct food purchases only"),
        "donor": funding("Demo Anonymous Donor", "cash", 1000, 0, commitment="unconfirmed"),
        "bake_sale": funding("Demo Bake Sale", "cash", 1500, 0, commitment="unconfirmed", notes="Fictional estimate"),
    }
    budgets = {}
    for key, source, program, amount in [
        ("gr_foundation", "foundation", "ASUFCGR", 2500), ("ew_foundation", "foundation", "ASUFCE&W", 1500),
        ("gr_provincial", "provincial", "ASUFCGR", 6000), ("sir_provincial", "provincial", "ASUFCSIR", 2000),
        ("gr_dining", "dining", "ASUFCGR", 1500), ("gr_market", "market", "ASUFCGR", 2000),
        ("fsbp_market", "market", "ASUFCFSBP", 1000),
    ]:
        budgets[key] = api.post("/budgets", {"funding_id": sources[source], "program_code": program,
                                             "cents": dollars(amount)})["id"]
    budgets["fsbp_breakfast"] = next(b["id"] for b in api.call("GET", "/budgets")
                                     if b["funding_id"] == sources["breakfast"])

    purchases = [
        ("2026-09-01", "Demo Grocery Mart", "Groceries", "Opening restock", [("gr_provincial", 228.69)]),
        ("2026-09-08", "Demo Wholesale", "Groceries", "Bulk pantry staples", [("gr_dining", 412.50)]),
        ("2026-09-12", "Demo Farmers Market", "Produce", "Weekly produce box", [("gr_market", 86.40)]),
        ("2026-09-18", "Demo Online Store", "Event supplies", "Workshop supplies", [("ew_foundation", 100.30)]),
        ("2026-09-21", "Demo Grocery Mart", "Groceries", "Breakfast restock", [("fsbp_breakfast", 240.32)]),
        ("2026-09-26", "Demo Farmers Market", "Produce", "Breakfast fruit", [("fsbp_market", 64.75)]),
        ("2026-10-02", "Demo Independent Grocer", "Event food", "Baking workshop ingredients", [("ew_foundation", 18.47)]),
        ("2026-10-05", "Demo Grocery Mart", "Groceries", "General restock", [("gr_provincial", 235.27)]),
        ("2026-10-06", "Demo Grocery Mart", "Groceries", "Breakfast restock", [("fsbp_breakfast", 231.79)]),
        ("2026-10-10", "Demo Farmers Market", "Produce", "Weekly produce box", [("gr_market", 92.10)]),
        ("2026-10-14", "Demo Grocery Mart", "Groceries", "Gluten-free and halal items", [("sir_provincial", 148.60)]),
        ("2026-10-20", "Demo Grocery Mart", "Groceries", "Shared restock split across programs",
         [("gr_provincial", 256.34), ("fsbp_breakfast", 246.22)]),
        ("2026-10-20", "Demo Online Store", "Event supplies", "Display signs", [("ew_foundation", 51.28)]),
        ("2026-10-24", "Demo Farmers Market", "Produce", "Weekly produce box", [("gr_market", 78.95)]),
        ("2026-10-27", "Demo Grocery Mart", "Groceries", "Breakfast restock", [("fsbp_breakfast", 107.17)]),
        ("2026-10-27", "Demo Delivery", "Event food", "Study night snacks", [("ew_foundation", 72.58)]),
        ("2026-11-03", "Demo Grocery Mart", "Groceries", "General restock", [("gr_provincial", 317.40)]),
        ("2026-11-03", "Demo Grocery Mart", "Groceries", "Breakfast restock", [("fsbp_breakfast", 256.77)]),
        ("2026-11-04", "Demo Online Store", "Storage", "Storage bins", [("gr_foundation", 102.59)]),
        ("2026-11-07", "Demo Wholesale", "Groceries", "Bulk rice and oats split",
         [("gr_dining", 300.00), ("gr_provincial", 145.80)]),
        ("2026-11-09", "Demo Farmers Market", "Produce", "Weekly produce box", [("gr_market", 81.30)]),
        ("2026-11-12", "Demo Grocery Mart", "Groceries", "Specialty diet items", [("sir_provincial", 132.44)]),
        ("2026-11-16", "Demo Grocery Mart", "Groceries", "General restock", [("gr_provincial", 402.09)]),
        ("2026-11-17", "Demo Grocery Mart", "Groceries", "Breakfast restock", [("fsbp_breakfast", 257.74)]),
        ("2026-11-18", "Demo Grocery Mart", "Groceries", "Breakfast restock", [("fsbp_breakfast", 166.25)]),
    ]
    created = []
    for day, supplier, kind, description, splits in purchases:
        allocations = [{"budget_id": budgets[key], "cents": dollars(amount)} for key, amount in splits]
        created.append(api.post("/transactions", {
            "purchase_date": day, "supplier": supplier, "purchase_type": kind, "description": description,
            "cents": sum(a["cents"] for a in allocations), "allocations": allocations,
        }))
    by_description = {p["description"]: p for p in created}

    # A partial refund, a void and a linked correction, so history and reports show each case.
    snacks = by_description["Study night snacks"]
    api.post(f"/transactions/{snacks['id']}/refunds", {
        "refund_date": "2026-10-28", "reason": "Fictional missing items refunded",
        "allocations": [{"budget_id": budgets["ew_foundation"], "cents": dollars(20.04)}]})
    signs = by_description["Display signs"]
    api.post(f"/transactions/{signs['id']}/void", {"reason": "Fictional duplicate entry of an earlier order"})
    bins = by_description["Storage bins"]
    api.post(f"/transactions/{bins['id']}/correct", {"reason": "Fictional receipt showed a lower total", "replacement": {
        "purchase_date": "2026-11-04", "supplier": "Demo Online Store", "purchase_type": "Storage",
        "description": "Storage bins (corrected total)", "cents": dollars(96.59),
        "allocations": [{"budget_id": budgets["gr_foundation"], "cents": dollars(96.59)}]}})

    api.post("/bank-statements", {"statement_date": "2026-10-31", "cents": dollars(23250.00),
                                  "note": "Fictional October statement"})
    print(f"Loaded fictional {YEAR} demo ledger: {len(sources)} funding sources, {len(budgets)} budgets, "
          f"{len(purchases) + 1} purchase records (one refund, one void, one correction) and a bank balance.")


if __name__ == "__main__":
    main()
