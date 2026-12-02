// Side panels that show one funding source or one purchase in full, with the actions that apply to it.
import { useEffect, useState, type ReactNode } from 'react';
import { ArrowRight, ReceiptText } from 'lucide-react';
import { cents, money, type Api, type Funding, type FundingReceipt, type Transaction } from './api';
import { DEMO, field, programName, shortDate, type Data, type Save } from './ui';
import type { Go } from './shell';
import { Sheet, SheetContent } from './components/ui/sheet';
import { Badge, type BadgeVariant } from './components/ui/badge';
import { carryLabel, fundingRules } from './pages/funding';

const DAY = 86_400_000;

/** How soon a funding source expires, as a badge. */
export function expiryBadge(expiry: string | null, today = new Date()): [BadgeVariant, string] | null {
  if (!expiry) return null;
  const days = Math.round((new Date(expiry + 'T00:00:00').getTime() - today.setHours(0, 0, 0, 0)) / DAY);
  if (days < 0) return ['danger', 'Expired ' + shortDate(expiry)];
  if (days <= 45) return ['warning', `Expires in ${days} ${days === 1 ? 'day' : 'days'}`];
  return ['muted', 'Expires ' + shortDate(expiry)];
}

function Stat({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-xl bg-[#f5f5f7] px-3 py-2.5">
      <div className="text-[11px] font-medium tracking-[0.04em] text-[#6e6e73] uppercase">{label}</div>
      <div className="mt-0.5 text-[17px] font-semibold tabular-nums">{value}</div>
      {note && <div className="text-[12px] text-[#86868b]">{note}</div>}
    </div>
  );
}

function Section({ title, children, action }: { title: string; children: ReactNode; action?: ReactNode }) {
  return (
    <section className="grid gap-2 border-t border-border pt-4">
      <div className="flex items-center justify-between gap-2">
        <h3 className="m-0 text-[15px] font-semibold">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  );
}

function Rows({ rows, empty }: { rows: [ReactNode, ReactNode, string?][]; empty: string }) {
  if (!rows.length) return <p className="m-0 text-[13px] text-muted-foreground">{empty}</p>;
  return (
    <ul className="m-0 grid list-none divide-y divide-border p-0">
      {rows.map(([left, right, key], i) => (
        <li key={key ?? i} className="flex items-baseline justify-between gap-4 py-2 text-[13px]">
          <span className="min-w-0 flex-1">{left}</span>
          <span className="max-w-[65%] text-right font-medium break-words tabular-nums">{right}</span>
        </li>
      ))}
    </ul>
  );
}

function Panel({ title, eyebrow, badges, onClose, children, footer }: {
  title: string;
  eyebrow: string;
  badges?: ReactNode;
  onClose: () => void;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <Sheet open onOpenChange={(open) => !open && onClose()}>
      <SheetContent side="right" title={title} closeLabel="Close details">
        <header className="border-b border-border px-6 pt-5 pb-4 pr-14">
          <div className="text-[12px] font-medium tracking-[0.04em] text-[#86868b] uppercase">{eyebrow}</div>
          <h2 className="m-0 mt-0.5 text-[22px] leading-7 font-bold tracking-[-0.02em]">{title}</h2>
          {badges && <div className="mt-2 flex flex-wrap gap-1.5">{badges}</div>}
        </header>
        <div className="grid flex-1 content-start gap-4 overflow-y-auto px-6 py-4">{children}</div>
        {footer && <footer className="flex flex-wrap gap-2 border-t border-border px-6 py-3">{footer}</footer>}
      </SheetContent>
    </Sheet>
  );
}

export function FundingDetail({ funding, data, api, save, busy, go, onClose }: {
  funding: Funding;
  data: Data;
  api: Api;
  save: Save;
  busy: boolean;
  go?: Go;
  onClose: () => void;
}) {
  const [receipts, setReceipts] = useState<FundingReceipt[] | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    setReceipts(null);
    api<FundingReceipt[]>('/funding/' + funding.id + '/receipts')
      .then((rows) => active && setReceipts(rows))
      .catch((e: Error) => active && setError(e.message));
    return () => {
      active = false;
    };
  }, [api, funding.id, funding.received_cents]);
  const budgets = data.budgets.filter((b) => b.funding_id === funding.id);
  const budgetIds = new Set(budgets.map((b) => b.id));
  const purchases = data.transactions
    .filter((t) => t.status === 'confirmed' && t.allocations.some((a) => budgetIds.has(a.budget_id)))
    .sort((a, b) => b.purchase_date.localeCompare(a.purchase_date));
  const spent = Math.max(0, funding.capacity_cents - funding.remaining_cents);
  const used = funding.capacity_cents > 0 ? Math.min(100, Math.round((spent / funding.capacity_cents) * 100)) : 0;
  const expiry = expiryBadge(funding.expiry);
  const outstanding = funding.expected_cents - funding.received_cents;
  const rules = fundingRules(funding);
  const anyOf = (list: string[], all: string) => (list.length ? list.join(', ') : all);
  return (
    <Panel
      title={funding.name}
      eyebrow={(funding.kind === 'cash' ? 'Cash' : 'Purchasing credit') + ' · ' + funding.academic_year}
      onClose={onClose}
      badges={
        <>
          {expiry && <Badge variant={expiry[0]}>{expiry[1]}</Badge>}
          {funding.commitment === 'unconfirmed' && <Badge variant="warning">Unconfirmed pledge</Badge>}
          {funding.organization && <Badge variant="muted">{funding.organization}</Badge>}
        </>
      }
      footer={
        go && (
          <>
            <button type="button" onClick={() => go('Transactions')}>
              Record a purchase
            </button>
            <button type="button" className="secondary" onClick={() => go('History', { query: funding.name })}>
              See all purchases <ArrowRight aria-hidden className="inline size-3.5" />
            </button>
          </>
        )
      }
    >
      <div className="grid grid-cols-2 gap-2">
        <Stat label="Left to spend" value={money(funding.remaining_cents)} note={`${used}% used`} />
        <Stat label="Received" value={money(funding.received_cents)} note={'of ' + money(funding.expected_cents) + ' awarded'} />
        <Stat label="Still expected" value={money(Math.max(0, outstanding))} note="Not spendable until received" />
        <Stat label="Not yet budgeted" value={money(funding.unallocated_cents)} />
      </div>
      <div className="h-2 overflow-hidden rounded-full bg-[#f3f3f8]" role="img" aria-label={`${used}% of this source is spent`}>
        <div
          className={funding.kind === 'cash' ? 'h-full rounded-full bg-cash' : 'h-full rounded-full bg-credit'}
          style={{ width: used + '%' }}
        />
      </div>
      <Section title="Rules">
        <Rows
          empty=""
          rows={[
            ['Programs', anyOf(rules.eligible_programs.map((code) => programName(data.programs, code)), 'Any program')],
            ['Suppliers', anyOf(rules.eligible_suppliers, 'Any supplier')],
            ['Purchase types', anyOf(rules.eligible_purchase_types, 'Any type')],
            ['Deadline', funding.expiry ? shortDate(funding.expiry) : 'No expiry date'],
            ...(!DEMO ? ([['Carry-forward to next year', carryLabel(funding)]] as [string, string][]) : []),
            ...(funding.expected_date ? ([['Expected on', shortDate(funding.expected_date)]] as [string, string][]) : []),
            ...(funding.returned_cents ? ([['Returned to funder', money(funding.returned_cents)]] as [string, string][]) : []),
          ]}
        />
        {funding.notes && !DEMO && <p className="m-0 text-[13px] text-muted-foreground">{funding.notes}</p>}
      </Section>
      <Section title="Budgets">
        <Rows
          empty="No program has a budget from this source yet."
          rows={budgets.map((b) => [
            programName(data.programs, b.program_code),
            `${money(b.remaining)} left of ${money(b.cents)}`,
            String(b.id),
          ])}
        />
      </Section>
      <Section title="Recent purchases">
        <Rows
          empty="Nothing has been spent from this source yet."
          rows={purchases.slice(0, 6).map((t) => [
            <>
              {t.supplier} <span className="text-muted-foreground">· {shortDate(t.purchase_date)}</span>
            </>,
            money(t.allocations.filter((a) => budgetIds.has(a.budget_id)).reduce((sum, a) => sum + a.cents, 0)),
            String(t.id),
          ])}
        />
      </Section>
      <Section title="Money received">
        {error ? (
          <p role="alert" className="m-0 text-[13px] text-destructive">
            {error}
          </p>
        ) : (
          <Rows
            empty={receipts ? 'No receipts recorded yet.' : 'Loading…'}
            rows={(receipts || []).map((r) => [
              r.received_on ? shortDate(r.received_on) : 'Date not recorded',
              money(r.cents),
              String(r.id),
            ])}
          />
        )}
        {outstanding > 0 && (
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={async (event) => {
              event.preventDefault();
              const form = event.currentTarget;
              const f = new FormData(form);
              setError('');
              try {
                const now = cents(field(f, 'amount'));
                await save(
                  '/funding/' + funding.id + '/received',
                  { received_cents: funding.received_cents + now, received_on: field(f, 'received_on') || null },
                  'PATCH',
                );
                form.reset();
              } catch (e) {
                setError((e as Error).message);
              }
            }}
          >
            <label className="grid flex-1 gap-1 text-[13px]">
              New money received (CAD)
              <input name="amount" type="number" min="0.01" step="0.01" required />
            </label>
            <label className="grid gap-1 text-[13px]">
              Date
              <input name="received_on" type="date" />
            </label>
            <button type="submit" disabled={busy}>
              Add receipt
            </button>
          </form>
        )}
      </Section>
    </Panel>
  );
}

export type PurchaseAction = 'correct' | 'void' | 'refund' | 'receipts';

export function PurchaseDetail({ tx, data, onClose, onAction, onOpen }: {
  tx: Transaction;
  data: Data;
  onClose: () => void;
  onAction: (action: PurchaseAction) => void;
  onOpen: (id: number) => void;
}) {
  const confirmed = tx.status === 'confirmed';
  const net = tx.cents - (tx.refunded_cents || 0);
  return (
    <Panel
      title={tx.supplier}
      eyebrow={'Purchase #' + tx.id + ' · ' + shortDate(tx.purchase_date)}
      onClose={onClose}
      badges={
        <>
          <Badge variant={confirmed ? 'success' : 'muted'}>{confirmed ? 'Confirmed' : 'Voided'}</Badge>
          {!!tx.refunded_cents && <Badge variant="info">Refunded {money(tx.refunded_cents)}</Badge>}
          {tx.purchase_type && <Badge variant="muted">{tx.purchase_type}</Badge>}
        </>
      }
      footer={
        <>
          {confirmed && !tx.refunded_cents && (
            <button type="button" className="secondary" onClick={() => onAction('correct')}>
              Correct
            </button>
          )}
          {confirmed && !DEMO && (
            <button type="button" className="secondary" onClick={() => onAction('refund')}>
              Refund
            </button>
          )}
          {!DEMO && (
            <button type="button" className="secondary" onClick={() => onAction('receipts')}>
              <ReceiptText aria-hidden className="inline size-3.5" /> Receipts
            </button>
          )}
          {confirmed && (
            <button type="button" className="secondary danger" onClick={() => onAction('void')}>
              Void
            </button>
          )}
        </>
      }
    >
      <div className="grid grid-cols-2 gap-2">
        <Stat label="Total" value={money(tx.cents)} note={tx.refunded_cents ? 'Net ' + money(net) : 'CAD'} />
        <Stat label="Date" value={shortDate(tx.purchase_date)} />
      </div>
      {tx.description && <p className="m-0 text-[14px]">{tx.description}</p>}
      <Section title="Paid from">
        <Rows
          empty="No allocations."
          rows={tx.allocations.map((a) => [
            <>
              {programName(data.programs, a.program)}
              <span className="block text-muted-foreground">
                {a.funding} · {a.kind === 'cash' ? 'Cash' : 'Credit'}
              </span>
            </>,
            money(a.cents),
            String(a.budget_id),
          ])}
        />
      </Section>
      {!!(tx.refunds?.length || tx.void_reason || tx.late_entry_reason || tx.original_id || tx.replacement_id) && (
        <Section title="History">
          <Rows
            empty=""
            rows={[
              ...(tx.refunds || []).map(
                (r) => [`Refund on ${shortDate(r.refund_date)}: ${r.reason}`, money(r.cents), 'r' + r.id] as [string, string, string],
              ),
              ...(tx.void_reason ? ([[`Voided${tx.voided_at ? ' on ' + shortDate(tx.voided_at) : ''}: ${tx.void_reason}`, '']] as [string, string][]) : []),
              ...(tx.late_entry_reason ? ([['Entered late: ' + tx.late_entry_reason, '']] as [string, string][]) : []),
            ]}
          />
          <div className="flex flex-wrap gap-2">
            {tx.original_id && (
              <button type="button" className="secondary" onClick={() => onOpen(tx.original_id!)}>
                Open the original #{tx.original_id}
              </button>
            )}
            {tx.replacement_id && (
              <button type="button" className="secondary" onClick={() => onOpen(tx.replacement_id!)}>
                Open the correction #{tx.replacement_id}
              </button>
            )}
          </div>
        </Section>
      )}
    </Panel>
  );
}
