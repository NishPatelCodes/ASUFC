// The app frame: Food Cupboard brand, grouped sidebar, top bar with search and year, mobile menu.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import {
  BarChart3,
  BookOpen,
  History as HistoryIcon,
  Landmark,
  LayoutDashboard,
  LogOut,
  Menu,
  PiggyBank,
  Plus,
  ReceiptText,
  Search,
  Store,
  Settings,
  Wallet,
} from 'lucide-react';
import logo from './brand-logo';
import { money } from './api';
import { cn } from './lib/utils';
import { DEMO, sectionOf, sections, tabLabel, type Data, type Page } from './ui';
import { Button } from './components/ui/button';
import { Sheet, SheetContent } from './components/ui/sheet';
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  Kbd,
} from './components/ui/command';

export type HistoryFilter = { query?: string; program?: string };
export type Go = (page: Page, filter?: HistoryFilter) => void;

const icons: Record<string, typeof Wallet> = {
  Home: LayoutDashboard,
  Purchases: ReceiptText,
  Funding: Landmark,
  Budgets: PiggyBank,
  Reports: BarChart3,
  Reconcile: Wallet,
  Settings: Settings,
};

// Daily work first; setup last.
const groups: { title: string; sections: string[] }[] = [
  { title: 'Daily', sections: ['Home', 'Purchases'] },
  { title: 'Money', sections: ['Funding', 'Budgets'] },
  { title: 'Check', sections: ['Reports', 'Reconcile'] },
  { title: 'Setup', sections: ['Settings'] },
];

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      {logo ? (
        <img src={logo} alt="" width={36} height={36} className="size-9 shrink-0 rounded-full" />
      ) : (
        <span
          aria-hidden
          className="grid size-9 shrink-0 place-items-center rounded-full bg-brand text-[11px] font-bold tracking-wide text-amber-300"
        >
          FC
        </span>
      )}
      {!compact && (
        <div className="min-w-0 leading-tight">
          <div className="truncate text-sm font-semibold">Food Cupboard</div>
          <div className="truncate text-xs text-muted-foreground">ASUFC Finance</div>
        </div>
      )}
    </div>
  );
}

function NavList({ page, go, onPick }: { page: Page; go: Go; onPick?: () => void }) {
  return (
    <nav aria-label="Finance workspace" className="grid gap-5">
      {groups.map((group) => {
        const items = group.sections
          .map((name) => sections.find((section) => section.name === name)!)
          .filter((section) => section && section.views.length);
        if (!items.length) return null;
        return (
          <div key={group.title} className="grid gap-0.5">
            <div className="px-2.5 pb-1 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">
              {group.title}
            </div>
            {items.map((section) => {
              const Icon = icons[section.name];
              const active = sectionOf(page).name === section.name;
              return (
                <button
                  key={section.name}
                  type="button"
                  aria-current={active ? 'page' : undefined}
                  onClick={() => {
                    go(section.views[0]);
                    onPick?.();
                  }}
                  className={cn(
                    'flex h-9 min-h-0 w-full items-center gap-2.5 rounded-md border-0 px-2.5 py-0 text-left text-sm font-normal shadow-none transition-colors',
                    active
                      ? 'bg-accent font-medium text-foreground hover:bg-accent'
                      : 'bg-transparent text-zinc-600 hover:bg-accent hover:text-foreground',
                  )}
                >
                  <Icon aria-hidden className={cn('size-4 shrink-0', active ? 'text-foreground' : 'text-zinc-500')} />
                  {section.name}
                </button>
              );
            })}
          </div>
        );
      })}
    </nav>
  );
}

function SidebarBody({
  page,
  go,
  footer,
  onPick,
}: {
  page: Page;
  go: Go;
  footer: ReactNode;
  onPick?: () => void;
}) {
  return (
    <>
      <div className="px-4 pt-5 pb-4">
        <Brand />
      </div>
      <div className="px-3 pb-3">
        <Button
          className="w-full"
          onClick={() => {
            go('Transactions');
            onPick?.();
          }}
        >
          <Plus aria-hidden />
          New purchase
        </Button>
      </div>
      <div className="flex-1 overflow-y-auto px-3 py-2">
        <NavList page={page} go={go} onPick={onPick} />
      </div>
      <div className="border-t border-border px-3 py-3">{footer}</div>
    </>
  );
}

function AccountFooter({ username, role, logout }: { username?: string; role?: string; logout?: () => void }) {
  return (
    <div className="flex items-center gap-2">
      <div className="grid size-8 shrink-0 place-items-center rounded-full bg-muted text-xs font-semibold uppercase">
        {(username || 'S').slice(0, 1)}
      </div>
      <div className="min-w-0 flex-1 truncate text-xs leading-tight text-muted-foreground">
        {DEMO ? 'Public demo' : 'Signed in as'}
        <span className="block truncate text-sm font-medium text-foreground">
          {username || 'Staff'}
          {!DEMO && role === 'admin' && <span className="font-normal text-muted-foreground"> · Admin</span>}
        </span>
      </div>
      {logout && (
        <Button variant="ghost" size="icon" onClick={logout} title="Sign out" aria-label="Sign out">
          <LogOut aria-hidden />
        </Button>
      )}
    </div>
  );
}

function SearchPalette({
  open,
  setOpen,
  data,
  year,
  go,
}: {
  open: boolean;
  setOpen: (open: boolean) => void;
  data: Data | null;
  year: string;
  go: Go;
}) {
  const pick = (fn: () => void) => () => {
    setOpen(false);
    fn();
  };
  const programs = useMemo(() => {
    if (!data) return [];
    const names = new Map(data.programs.map((p) => [p.code, p.name]));
    return data.dashboard.programs.map((p) => ({
      code: p.program_code,
      name: names.get(p.program_code) || p.program_code,
      left: p.allocated - p.spent,
    }));
  }, [data]);
  const funding = useMemo(() => (data ? data.funding.filter((f) => f.academic_year === year) : []), [data, year]);
  const suppliers = useMemo(() => {
    const totals = new Map<string, { cents: number; count: number }>();
    for (const t of data?.transactions || []) {
      if (t.status !== 'confirmed' || !t.allocations.some((a) => a.academic_year === year)) continue;
      const row = totals.get(t.supplier) || { cents: 0, count: 0 };
      totals.set(t.supplier, { cents: row.cents + t.cents, count: row.count + 1 });
    }
    return [...totals].sort((a, b) => b[1].cents - a[1].cents);
  }, [data, year]);
  return (
    <CommandDialog open={open} onOpenChange={setOpen} label="Search the finance workspace">
      <CommandInput placeholder="Search pages, programs, funding or suppliers…" />
      <CommandList>
        <CommandEmpty>No matches.</CommandEmpty>
        <CommandGroup heading="Actions">
          <CommandItem onSelect={pick(() => go('Transactions'))}>
            <Plus aria-hidden /> Record a purchase
          </CommandItem>
          <CommandItem onSelect={pick(() => go('Reports'))}>
            <BookOpen aria-hidden /> Download a report
          </CommandItem>
        </CommandGroup>
        <CommandGroup heading="Pages">
          {sections.flatMap((section) =>
            section.views.map((view) => {
              const Icon = icons[section.name];
              const name = section.views.length > 1 ? `${section.name} › ${tabLabel[view] ?? view}` : section.name;
              return (
                <CommandItem key={view} value={'page ' + name + ' ' + view} onSelect={pick(() => go(view))}>
                  <Icon aria-hidden /> {name}
                </CommandItem>
              );
            }),
          )}
        </CommandGroup>
        {programs.length > 0 && (
          <CommandGroup heading={`Programs · ${year}`}>
            {programs.map((p) => (
              <CommandItem
                key={p.code}
                value={`program ${p.code} ${p.name}`}
                onSelect={pick(() => go('History', { program: p.code }))}
              >
                <PiggyBank aria-hidden />
                <span className="flex-1 truncate">{p.name}</span>
                <span className={cn('tabular-nums text-xs', p.left < 0 ? 'text-destructive' : 'text-muted-foreground')}>
                  {money(p.left)} left
                </span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {funding.length > 0 && (
          <CommandGroup heading={`Funding · ${year}`}>
            {funding.map((f) => (
              <CommandItem
                key={f.id}
                value={`funding ${f.name} ${f.organization}`}
                onSelect={pick(() => go('Funding & grants'))}
              >
                <Landmark aria-hidden />
                <span className="flex-1 truncate">{f.name}</span>
                <span className="text-xs tabular-nums text-muted-foreground">{money(f.remaining_cents)} left</span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        {suppliers.length > 0 && (
          <CommandGroup heading={`Suppliers · ${year}`}>
            {suppliers.map(([name, s]) => (
              <CommandItem
                key={name}
                value={'supplier ' + name}
                onSelect={pick(() => go('History', { query: name }))}
              >
                <Store aria-hidden />
                <span className="flex-1 truncate">{name}</span>
                <span className="text-xs tabular-nums text-muted-foreground">
                  {money(s.cents)} · {s.count} {s.count === 1 ? 'purchase' : 'purchases'}
                </span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
      </CommandList>
    </CommandDialog>
  );
}

export function AppShell({
  page,
  go,
  data,
  year,
  yearControl,
  eyebrow,
  heading,
  tabs,
  username,
  role,
  logout,
  children,
}: {
  page: Page;
  go: Go;
  data: Data | null;
  year: string;
  yearControl: ReactNode;
  eyebrow: string;
  heading: ReactNode;
  tabs?: ReactNode;
  username?: string;
  role?: string;
  logout?: () => void;
  children: ReactNode;
}) {
  const [menuOpen, setMenuOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchOpen((open) => !open);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const footer = <AccountFooter username={username} role={role} logout={logout} />;
  return (
    <div className="app-shell min-h-screen bg-background lg:grid lg:grid-cols-[248px_minmax(0,1fr)]">
      <a className="skip-link" href="#workspace-main">
        Skip to content
      </a>
      <aside className="sticky top-0 hidden h-screen flex-col border-r border-border bg-sidebar lg:flex">
        <SidebarBody page={page} go={go} footer={footer} />
      </aside>
      <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
        <SheetContent title="Menu">
          <SidebarBody page={page} go={go} footer={footer} onPick={() => setMenuOpen(false)} />
        </SheetContent>
      </Sheet>
      <div className="min-w-0">
        <div className="sticky top-0 z-30 flex h-14 items-center gap-2 border-b border-border bg-background/90 px-4 backdrop-blur lg:px-8">
          <Button
            variant="ghost"
            size="icon"
            className="lg:hidden"
            aria-label="Open menu"
            onClick={() => setMenuOpen(true)}
          >
            <Menu aria-hidden />
          </Button>
          <div className="lg:hidden">
            <Brand compact />
          </div>
          <button
            type="button"
            onClick={() => setSearchOpen(true)}
            aria-keyshortcuts="Control+K"
            className="ml-auto flex h-9 min-h-0 w-full max-w-sm items-center gap-2 rounded-md border border-border bg-card px-3 py-0 text-left text-sm font-normal text-muted-foreground shadow-xs hover:bg-accent lg:ml-0"
          >
            <Search aria-hidden className="size-4" />
            <span className="flex-1 truncate">Search…</span>
            <Kbd className="hidden sm:inline-flex">Ctrl K</Kbd>
          </button>
          <div className="ml-auto shrink-0">{yearControl}</div>
        </div>
        <main id="workspace-main" tabIndex={-1} className="mx-auto w-full max-w-[1280px] px-4 py-6 outline-none lg:px-8">
          <header className="mb-6">
            <div className="eyebrow mb-1">{eyebrow}</div>
            {heading}
            {tabs && <div className="mt-4">{tabs}</div>}
          </header>
          {children}
        </main>
      </div>
      <SearchPalette open={searchOpen} setOpen={setSearchOpen} data={data} year={year} go={go} />
    </div>
  );
}
