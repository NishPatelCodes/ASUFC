import React, { useState } from 'react';
import { money } from './api';
import type {
  Program,
  Funding,
  Budget,
  Transaction,
  Dashboard,
  AuditEvent,
  AcademicPeriod,
  FundingTransfer,
  CatalogEntry,
} from './api';

export const DEMO = import.meta.env.MODE === 'pages';
export type Data = {
  programs: Program[];
  funding: Funding[];
  budgets: Budget[];
  transactions: Transaction[];
  dashboard: Dashboard;
  audit: AuditEvent[];
  periods: AcademicPeriod[];
  transfers: FundingTransfer[];
  catalog: CatalogEntry[];
};
export type Save = (path: string, body: unknown, method?: string) => Promise<void>;
export const pages = [
  'Overview',
  'Funding & grants',
  'Programs & budgets',
  'Transactions',
  'History',
  'Audit log',
  'Reports',
  ...(!DEMO ? (['Financial insights', 'Assistant'] as const) : []),
  'Academic years',
  'Reconciliation',
  'Excel import',
  ...(!DEMO ? (['Names'] as const) : []),
  'Account',
] as const;
export type Page = (typeof pages)[number];
/** The sidebar shows seven sections; screens inside a section appear as tabs. */
export const sections: { name: string; views: Page[] }[] = [
  { name: 'Home', views: ['Overview'] },
  { name: 'Purchases', views: ['Transactions', 'History'] },
  { name: 'Funding', views: ['Funding & grants'] },
  { name: 'Budgets', views: ['Programs & budgets'] },
  { name: 'Reports', views: ['Reports', 'Financial insights', 'Assistant'] },
  { name: 'Reconcile', views: ['Reconciliation'] },
  { name: 'Settings', views: ['Academic years', 'Excel import', 'Names', 'Account', 'Audit log'] },
].map((s) => ({ ...s, views: s.views.filter((v) => (pages as readonly string[]).includes(v)) as Page[] }));
export const sectionOf = (view: Page) => sections.find((s) => s.views.includes(view))!;
/** Tab labels for screens inside a section. */
export const tabLabel: Partial<Record<Page, string>> = {
  Transactions: 'Record',
  History: 'History',
  Reports: 'Spending',
  'Financial insights': 'Insights',
  Assistant: 'Assistant',
  'Academic years': 'Academic years',
  'Excel import': 'Import',
  Names: 'Names',
  Account: 'Account',
  'Audit log': 'Activity log',
};
export const field = (f: FormData, k: string) => String(f.get(k) || '');
/** "Nov 23, 2026" for an ISO date; leaves anything else as it is. */
export const shortDate = (iso?: string | null) =>
  !iso
    ? ''
    : /^\d{4}-\d{2}-\d{2}/.test(iso)
      ? new Date(iso.slice(0, 10) + 'T00:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })
      : iso;
/** A program's name for its code, so screens never show bare codes. */
export const programName = (programs: { code: string; name: string }[], code?: string | null) =>
  (code && programs.find((p) => p.code === code)?.name) || code || '';
export function Input({
  name,
  label,
  type = 'text',
  required = true,
  defaultValue,
  list,
}: {
  name: string;
  label: string;
  type?: string;
  required?: boolean;
  defaultValue?: string;
  list?: string;
}) {
  return (
    <label>
      {label}
      <input
        name={name}
        type={type}
        required={required}
        defaultValue={defaultValue}
        list={list}
        autoComplete={list ? 'off' : undefined}
        step={type === 'number' ? '0.01' : undefined}
        min={type === 'number' ? '0' : undefined}
      />
    </label>
  );
}
export function ProgramSelect({
  programs,
  name = 'program',
  optional = false,
}: {
  programs: Program[];
  name?: string;
  optional?: boolean;
}) {
  return (
    <select
      aria-label={
        name === 'suggestProgram' ? 'Program for suggestion' : optional ? 'Program restriction' : 'Program'
      }
      name={name}
      required={!optional}
    >
      {optional && <option value="">All programs</option>}
      {programs.map((p) => (
        <option key={p.code} value={p.code}>
          {p.name} · {p.code}
        </option>
      ))}
    </select>
  );
}
export function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="panel">
      <h2>{title}</h2>
      {children}
    </section>
  );
}
export function Form({
  children,
  onSubmit,
  button,
  busy,
  formRef,
  danger = false,
}: {
  children: React.ReactNode;
  onSubmit: (data: FormData) => Promise<void>;
  button: string;
  busy: boolean;
  formRef?: React.Ref<HTMLFormElement>;
  /** Style the submit button as a destructive action. */
  danger?: boolean;
}) {
  const [error, setError] = useState('');
  return (
    <form
      ref={formRef}
      onSubmit={async (e) => {
        e.preventDefault();
        setError('');
        const el = e.currentTarget;
        try {
          await onSubmit(new FormData(el));
          el.reset();
        } catch (e) {
          setError(String((e as Error).message));
        }
      }}
    >
      {children}
      {error && (
        <p role="alert" className="error">
          {error !== 'No changes made.' && <b>Not saved. </b>}
          {error}
        </p>
      )}
      <button disabled={busy} type="submit" className={danger ? 'danger' : undefined}>
        {button}
      </button>
    </form>
  );
}
export function BalanceMetrics({ values }: { values: [string, number][] }) {
  return (
    <div className="balance-metrics">
      {values.map(([label, amount]) => (
        <div className="metric" key={label}>
          <span>{label}</span>
          <strong>{money(amount)}</strong>
        </div>
      ))}
    </div>
  );
}

/** Suggest the shared supplier and purchase type spellings in text inputs. */
export function CatalogLists({ catalog }: { catalog: CatalogEntry[] }) {
  return (
    <>
      {(['supplier', 'purchase_type'] as const).map((kind) => (
        <datalist id={'catalog-' + kind} key={kind}>
          {catalog
            .filter((entry) => entry.kind === kind)
            .map((entry) => (
              <option key={entry.id} value={entry.name} />
            ))}
        </datalist>
      ))}
    </>
  );
}
export function CatalogSelect({
  catalog,
  kind,
  label,
  value,
  onChange,
}: {
  catalog: CatalogEntry[];
  kind: CatalogEntry['kind'];
  label: string;
  value: string;
  onChange: (value: string) => void;
}) {
  const names = catalog.filter((entry) => entry.kind === kind).map((entry) => entry.name);
  return (
    <label>
      {label}
      <select value={value} onChange={(event) => onChange(event.target.value)}>
        <option value="">All</option>
        {value && !names.includes(value) && <option value={value}>{value}</option>}
        {names.map((name) => (
          <option key={name} value={name}>
            {name}
          </option>
        ))}
      </select>
    </label>
  );
}

/** A section that starts folded, for tasks staff need less often. */
export function Fold({ title, hint, children }: { title: string; hint: string; children: React.ReactNode }) {
  return (
    <details className="fold">
      <summary>
        <span>{title}</span>
        <small>{hint}</small>
      </summary>
      <div className="fold-body">{children}</div>
    </details>
  );
}
