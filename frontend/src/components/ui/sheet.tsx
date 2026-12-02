import * as React from 'react';
import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { cn } from '../../lib/utils';

// A side panel built on the Radix dialog: the menu on small screens (left) and detail panels (right).
export const Sheet = Dialog.Root;
export const SheetTrigger = Dialog.Trigger;
export const SheetClose = Dialog.Close;

export function SheetContent({
  className,
  children,
  title,
  side = 'left',
  closeLabel = 'Close menu',
  ...props
}: React.ComponentProps<typeof Dialog.Content> & { title: string; side?: 'left' | 'right'; closeLabel?: string }) {
  return (
    <Dialog.Portal>
      <Dialog.Overlay className="fixed inset-0 z-40 bg-black/40" />
      <Dialog.Content
        aria-describedby={undefined}
        className={cn(
          side === 'left'
            ? 'fixed inset-y-0 left-0 z-50 flex w-72 max-w-[85vw] flex-col border-r border-border bg-sidebar shadow-lg outline-none'
            : 'fixed inset-y-0 right-0 z-50 flex w-[480px] max-w-[100vw] flex-col border-l border-border bg-card shadow-2xl outline-none',
          className,
        )}
        {...props}
      >
        <Dialog.Title className="sr-only">{title}</Dialog.Title>
        {children}
        <Dialog.Close
          aria-label={closeLabel}
          className="absolute top-3 right-3 grid size-8 min-h-0 place-items-center rounded-md border-0 bg-transparent p-0 text-muted-foreground hover:bg-accent"
        >
          <X className="size-4" />
        </Dialog.Close>
      </Dialog.Content>
    </Dialog.Portal>
  );
}
