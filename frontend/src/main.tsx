import { useState, useEffect, useMemo, useRef } from 'react';
import { createRoot } from 'react-dom/client';
import {
  makeApi,
  CatalogEntry,
  Session,
  Program,
  Funding,
  Budget,
  Transaction,
  Dashboard,
  Api,
  AuditEvent,
  AcademicPeriod,
  FundingTransfer,
} from './api';
import './brand-font';
import './index.css';
import { makeDemoApi } from './demo';
import { desktop, DesktopBackup } from './desktop-backup';
import { FinancialInsights } from './financial-insights';
import { FinanceAssistant } from './assistant';
import { StaffSetup } from './staff-setup';
import { DEMO, Data, Save, Page, field, Input, sectionOf, tabLabel } from './ui';
import { Tabs } from './components/ui/tabs';
import { CatalogManager } from './pages/catalog';
import { Overview } from './pages/overview';
import { FundingPage } from './pages/funding';
import { BudgetsPage } from './pages/budgets';
import { TransactionsPage, History } from './pages/purchases';
import { AuditLog, Reports } from './pages/reports';
import { AcademicYears, Reconciliation, ExcelImport } from './pages/settings';
import { Account, BankBalanceCheck } from './pages/accounts';
import { AppShell, Brand, type HistoryFilter } from './shell';

function Workspace({ api, logout, session }: { api: Api; logout?: () => void; session?: Session }) {
  const [year, setYear] = useState('2026-2027');
  const [page, setPage] = useState<Page>('Overview');
  const [data, setData] = useState<Data | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState('');
  const [version, setVersion] = useState(0);
  // A search result can open History already filtered; the key resets History's own filters.
  const [historyFilter, setHistoryFilter] = useState<{ filter?: HistoryFilter; n: number }>({ n: 0 });
  const heading = useRef<HTMLHeadingElement>(null);
  const loadedYear = useRef('');
  const openPage = (next: Page, filter?: HistoryFilter) => {
    setPage(next);
    if (next === 'History') setHistoryFilter((old) => ({ filter, n: old.n + 1 }));
    setMessage('');
    requestAnimationFrame(() => heading.current?.focus());
  };
  useEffect(() => {
    let active = true;
    // Keep the current page on screen while a save refreshes it; clear it only when the year changes.
    if (loadedYear.current !== year) setData(null);
    setError('');
    Promise.all([
      api<Program[]>('/programs'),
      api<Funding[]>('/funding'),
      api<Budget[]>('/budgets'),
      api<Transaction[]>('/transactions'),
      api<Dashboard>('/dashboard?year=' + encodeURIComponent(year)),
      api<AuditEvent[]>('/audit'),
      api<AcademicPeriod[]>('/academic-years'),
      api<FundingTransfer[]>('/funding-transfers'),
      api<CatalogEntry[]>('/catalog'),
    ])
      .then(([programs, funding, budgets, transactions, dashboard, audit, periods, transfers, catalog]) => {
        if (!active) return;
        loadedYear.current = year;
        setData({
          programs,
          funding,
          budgets,
          transactions,
          dashboard,
          audit,
          periods,
          transfers,
          catalog,
        });
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, [api, year, version]);
  useEffect(() => {
    if (!message) return;
    const timer = setTimeout(() => setMessage(''), 6000);
    return () => clearTimeout(timer);
  }, [message]);
  const save: Save = async (path, body, method = 'POST') => {
    setBusy(true);
    setMessage('');
    try {
      await api(path, method, body);
      setMessage(savedMessage(path, method));
      setVersion((v) => v + 1);
    } finally {
      setBusy(false);
    }
  };
  const eyebrow = desktop
    ? 'STAFF DESKTOP LEDGER'
    : DEMO
      ? 'PUBLIC DEMONSTRATION'
      : import.meta.env.DEV
        ? 'STAFF WORKSPACE · DEVELOPMENT'
        : 'STAFF WORKSPACE';
  const yearControl = (
    <select
      aria-label="Academic year"
      value={year}
      onChange={(e) => setYear(e.target.value)}
      className="h-9 w-auto min-h-0 rounded-md border border-border bg-card px-2.5 py-0 text-sm shadow-xs"
    >
      {Array.from(
        new Set([
          year,
          '2026-2027',
          ...(data?.periods || []).map((p) => p.academic_year),
          ...(data?.funding || []).map((f) => f.academic_year),
        ]),
      )
        .sort()
        .map((y) => (
          <option key={y} value={y}>
            {y}
          </option>
        ))}
    </select>
  );
  const section = sectionOf(page);
  const pendingCount = data?.dashboard.pending?.count ?? 0;
  return (
    <AppShell
      page={page}
      go={openPage}
      data={data}
      year={year}
      yearControl={yearControl}
      eyebrow={eyebrow}
      heading={
        <h1 ref={heading} tabIndex={-1} className="outline-none">
          {section.name}
        </h1>
      }
      tabs={
        section.views.length > 1 ? (
          <Tabs
            label={section.name}
            value={page}
            onChange={(view) => openPage(view)}
            items={section.views.map((view) => ({
              value: view,
              label: (
                <>
                  {tabLabel[view] ?? view}
                  {view === 'Transactions' && pendingCount > 0 && (
                    <span className="rounded-full bg-amber-100 px-1.5 text-[11px] font-semibold text-amber-900">
                      {pendingCount}
                    </span>
                  )}
                </>
              ),
            }))}
          />
        ) : undefined
      }
      username={session?.username ?? (DEMO ? 'demo' : undefined)}
      role={session?.role}
      logout={logout}
    >
        {DEMO && (
          <div className="demo-banner" role="note">
            <strong>Public demonstration — fictional data only.</strong> Changes reset when you reload. Some
            server-only tools are hidden.
          </div>
        )}
        {message && (
          <p role="status" className="success toast">
            {message}
            <button
              type="button"
              className="toast-close"
              aria-label="Dismiss message"
              onClick={() => setMessage('')}
            >
              ×
            </button>
          </p>
        )}
        {error ? (
          <p role="alert" className="error">
            {error} <button onClick={() => setVersion((v) => v + 1)}>Retry</button>
          </p>
        ) : !data ? (
          <p>Loading financial records…</p>
        ) : page === 'Overview' ? (
          <Overview data={data} year={year} openPage={openPage} api={api} />
        ) : page === 'Funding & grants' ? (
          <FundingPage data={data} year={year} save={save} busy={busy} api={api} go={openPage} />
        ) : page === 'Programs & budgets' ? (
          <BudgetsPage data={data} year={year} save={save} busy={busy} api={api} go={openPage} />
        ) : page === 'Transactions' ? (
          <TransactionsPage key={year} data={data} year={year} save={save} busy={busy} api={api} />
        ) : page === 'History' ? (
          <History
            key={year + historyFilter.n}
            data={data}
            year={year}
            save={save}
            busy={busy}
            api={api}
            initial={historyFilter.filter}
          />
        ) : page === 'Audit log' ? (
          <AuditLog events={data.audit} programs={data.programs} />
        ) : page === 'Reports' ? (
          <Reports key={year} data={data} year={year} api={api} />
        ) : page === 'Financial insights' ? (
          <FinancialInsights year={year} programs={data.programs} api={api} />
        ) : !DEMO && page === 'Assistant' ? (
          <FinanceAssistant key={year} year={year} programs={data.programs} api={api} openPage={openPage} />
        ) : page === 'Academic years' ? (
          <AcademicYears data={data} save={save} busy={busy} />
        ) : page === 'Reconciliation' ? (
          <>
            <Reconciliation api={api} year={year} />
            {!DEMO && (
              <details className="fold">
                <summary>
                  Optional: compare with a bank balance
                  <small>Only needed if you want to check the ledger against a bank statement.</small>
                </summary>
                <BankBalanceCheck api={api} />
              </details>
            )}
          </>
        ) : page === 'Names' ? (
          <CatalogManager catalog={data.catalog} save={save} busy={busy} />
        ) : page === 'Account' ? (
          desktop ? (
            <DesktopBackup api={api} />
          ) : (
            logout && <Account api={api} onChanged={logout} session={session} />
          )
        ) : (
          <>
            {!DEMO && !data.periods.length && !data.funding.length && (
              <StaffSetup
                api={api}
                onApplied={(text) => {
                  setMessage(text);
                  setVersion((v) => v + 1);
                }}
              />
            )}
            <ExcelImport
              api={api}
              data={data}
              onImported={(count) => {
                setMessage(count + ' purchases imported.');
                setVersion((v) => v + 1);
              }}
            />
          </>
        )}
    </AppShell>
  );
}
/** A short confirmation that says what was saved. */
function savedMessage(path: string, method: string) {
  const rules: [RegExp, string][] = [
    [/\/void$/, 'Purchase voided. It stays in the history with its reason.'],
    [/\/correct$/, 'Correction saved. The original stays in the history.'],
    [/\/refunds$/, 'Refund recorded.'],
    [/^\/purchase-intake\/.+\/confirm$/, 'Pending purchase confirmed.'],
    [/^\/transactions$/, 'Purchase saved.'],
    [/^\/funding-transfers/, 'Transfer saved.'],
    [/^\/funding\/.+\/received$/, 'Money received is recorded.'],
    [/^\/funding/, method === 'POST' && /^\/funding$/.test(path) ? 'Funding source added.' : 'Funding source updated.'],
    [/^\/budgets/, 'Budget saved.'],
    [/^\/programs/, 'Program added.'],
    [/^\/academic-years/, 'Academic year saved.'],
    [/^\/catalog\/.+\/merge$/, 'Names merged.'],
    [/^\/catalog/, 'Name list updated.'],
  ];
  return rules.find(([rule]) => rule.test(path))?.[1] ?? 'Saved.';
}
function WebApp() {
  const api = useMemo(() => (DEMO ? makeDemoApi() : makeApi()), []);
  const [session, setSession] = useState<Session | null>(null);
  const authenticated = session !== null;
  const setAuthenticated = (signedIn: boolean) => {
    if (!signedIn) setSession(null);
    else
      api<Session>('/auth/session')
        .then(setSession)
        .catch(() => setSession(null));
  };
  const [checking, setChecking] = useState(true),
    [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  useEffect(() => {
    api<Session>('/auth/session')
      .then(setSession)
      .catch(() => {})
      .finally(() => setChecking(false));
  }, [api]);
  if (checking) return <p>Checking staff session…</p>;
  if (authenticated)
    return (
      <Workspace
        api={api}
        session={session}
        logout={() => {
          api('/auth/logout', 'POST')
            .then(() => setAuthenticated(false))
            .catch((e) => {
              setError(e.message);
              setAuthenticated(false);
            });
        }}
      />
    );
  return (
    <div className="login">
      <section className="panel">
        <div className="mb-6">
          <Brand />
        </div>
        <h2 className="mb-1 text-lg">{DEMO ? 'ASUFC Finance demo' : 'Sign in'}</h2>
        <p className="muted mt-0 mb-5">
          {DEMO
            ? 'Public demonstration. All records are fictional. No server or real authentication is connected.'
            : import.meta.env.DEV
              ? 'Development workspace. Use fictional records only.'
              : 'Sign in with your own staff account.'}
        </p>
        {DEMO ? (
          <button
            onClick={async () => {
              await api('/auth/login', 'POST', { username: 'demo', password: 'demo' });
              setAuthenticated(true);
            }}
          >
            Enter public demo
          </button>
        ) : (
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              const el = e.currentTarget;
              const f = new FormData(el);
              setBusy(true);
              setError('');
              try {
                await api('/auth/login', 'POST', {
                  username: field(f, 'user'),
                  password: field(f, 'password'),
                });
                el.reset();
                setAuthenticated(true);
              } catch (e) {
                setError((e as Error).message);
              } finally {
                setBusy(false);
              }
            }}
          >
            <Input name="user" label="Username" />
            <Input name="password" label="Password" type="password" />
            {error && (
              <p role="alert" className="error">
                {error}
              </p>
            )}
            <button disabled={busy}>Sign in</button>
          </form>
        )}
      </section>
    </div>
  );
}
function DesktopApp() {
  const api = useMemo(makeApi, []);
  return <Workspace api={api} />;
}

createRoot(document.getElementById('root')!).render(desktop && !DEMO ? <DesktopApp /> : <WebApp />);
