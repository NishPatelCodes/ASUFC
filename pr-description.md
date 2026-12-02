## Fit the staff workflow shown by the 2026–27 budget tracker

The staff tracker exposed several gaps between how the Food Cupboard records money and what the app could hold. This change addresses them, keeps all calculations on the server in integer cents, and records a reason for every new kind of adjustment.

### What staff can now do
- **Start from the tracker workbook.** Under *Excel import*, upload the tracker (.xlsx). Its funding section becomes funding sources (cash or supplier credits, received or expected, pledge status, "spend by" expiry, credit supplier). Each expense becomes a pending purchase, because the tracker does not say which funding paid. Staff review warnings and row errors before applying. Nothing is saved until they click *Apply*.
- **Enter late receipts.** Eligibility is judged on the purchase date. A purchase made on or before a grant's expiry can be entered afterwards with a late-entry reason. Purchases dated after expiry, or in the future, are still rejected.
- **Keep one spelling per supplier and purchase type.** Names that differ only by case or spacing resolve to one catalog entry. Forms suggest existing names, report filters are dropdowns, and *Merge duplicate names* renames a typo everywhere (purchases, pending purchases, spending rules) in one audited transaction.
- **Record refunds**, such as a partial delivery refund, against the budgets that paid. Balances, reports and suggestions use net spending, and the original purchase stays in history.
- **Return unused funds to a funder** for grants that require it. This lowers that source's capacity.
- **Mark pledges as unconfirmed**, such as an estimated bake sale, separately from committed expected funding. Optionally create the budget automatically for a single-program grant.
- **Check the bank balance.** Record a statement balance and date to see the difference from ledger cash (cash receipts less cash spending, refunds and returns; credits excluded), with likely causes listed: pending purchases and undated receipts.
- **Sign in with named accounts.** Administrators add, disable and reset staff accounts. The audit log records who made each change. Sign-in throttling is per username, so one person's failed attempts no longer lock everyone out. Operator recovery can target a named account and reactivate it.

### Engineering changes
- Schema changes are now numbered, forward-only migrations (`backend/app/migrations.py`), recorded in `schema_migration`. Version 1 is the existing `schema.sql`, so existing ledgers upgrade in place.
- Funding rules are always stored in `funding_eligibility`. Older records and older desktop backups are backfilled.
- Business dates use `ASUFC_TIMEZONE` (default `America/Halifax`) instead of the server clock. Adds `tzdata`.
- Removed the duplicate `POST /programs` route and the duplicate *Add a program* form.
- Split the single-line `main.tsx` into formatted page modules under `frontend/src/pages`, with no behaviour change in that commit.
- Desktop encrypted backups include the new tables and still restore 0.2–0.4 backups.
- The public demo serves a fictional name list. All new server-only features are hidden there.

### Verification (local, disposable PostgreSQL 16, fictional data)
- Backend: 81 passed (new: refunds, returns, pledges, automatic budgets, bank comparison, catalog merge, late entry, named accounts, migrations, backup round trip, tracker import).
- Frontend: 9 unit tests passed; `npm run build` and `npm run build:pages` passed; Pages browser check passed.
- Staff browser tests: 3 passed (existing finance and security tests, plus a new refund, bank check, catalog and account test).
- I checked the tracker reader against the private 2026–27 workbook locally without saving or committing it: 9 funding sources, 17 pending purchases totalling $3,271.23, one warning for a grant whose program needs review.

**Not run:** GitHub CI, dependency audits, the desktop packaging matrix, or a disconnected desktop upgrade drill.

### Decisions for the board
- Should late entries have a deadline or need a second person's approval?
- Should supplier names be a closed list rather than suggestions?
- Should purchases above some amount need approval from another account?
- What was the bank balance held before this ledger (enter it as an opening cash source)?
- Is "what is left divided by the weeks left" the right weekly allowance for programs, or should some weeks (exams, holidays) count less?
- Should the "Spending too fast" warning on a program also appear under "Needs attention" on Home?

🤖 Generated with [Claude Code](https://claude.com/claude-code)
