import * as React from 'react';
import { cn } from '../../lib/utils';

/** shadcn-style segmented tabs. Arrow keys move between tabs. */
export function Tabs<T extends string>({
  value,
  onChange,
  items,
  label,
}: {
  value: T;
  onChange: (value: T) => void;
  items: { value: T; label: React.ReactNode }[];
  label: string;
}) {
  const refs = React.useRef<(HTMLButtonElement | null)[]>([]);
  return (
    <div
      role="tablist"
      aria-label={label}
      className="inline-flex max-w-full gap-1 overflow-x-auto rounded-xl bg-[#ececf1] p-1"
      onKeyDown={(e) => {
        if (e.key !== 'ArrowRight' && e.key !== 'ArrowLeft') return;
        const i = items.findIndex((item) => item.value === value);
        const next = (i + (e.key === 'ArrowRight' ? 1 : items.length - 1)) % items.length;
        onChange(items[next].value);
        refs.current[next]?.focus();
      }}
    >
      {items.map((item, i) => {
        const active = item.value === value;
        return (
          <button
            key={item.value}
            ref={(el) => {
              refs.current[i] = el;
            }}
            type="button"
            role="tab"
            aria-selected={active}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(item.value)}
            className={cn(
              'inline-flex h-8 min-h-0 items-center gap-1.5 rounded-lg border-0 px-3.5 py-0 text-[13px] font-medium whitespace-nowrap shadow-none transition-colors',
              active
                ? 'bg-white text-foreground shadow-[0_1px_3px_rgba(16,24,40,.12)] hover:bg-white'
                : 'bg-transparent text-[#6e6e73] hover:bg-white/60 hover:text-foreground',
            )}
          >
            {item.label}
          </button>
        );
      })}
    </div>
  );
}
