import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from '../../lib/utils';

// shadcn/ui-style button. Every variant sets its own background, border, padding and radius,
// so the older global `button` styles never leak into it.
export const buttonVariants = cva(
  'inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-md border text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4 [&_svg]:shrink-0 cursor-pointer',
  {
    variants: {
      variant: {
        default: 'border-transparent bg-primary text-primary-foreground shadow-xs hover:bg-zinc-800',
        outline: 'border-border bg-card text-foreground shadow-xs hover:bg-accent',
        secondary: 'border-transparent bg-muted text-foreground hover:bg-zinc-200',
        ghost: 'border-transparent bg-transparent text-foreground shadow-none hover:bg-accent',
        destructive: 'border-transparent bg-destructive text-white hover:bg-red-800',
        link: 'border-transparent bg-transparent text-foreground underline-offset-4 hover:underline shadow-none',
      },
      size: {
        default: 'h-9 min-h-0 px-4 py-2',
        sm: 'h-8 min-h-0 px-3 py-1 text-[13px]',
        lg: 'h-10 min-h-0 px-6 py-2',
        icon: 'size-9 min-h-0 p-0',
      },
    },
    defaultVariants: { variant: 'default', size: 'default' },
  },
);

export const Button = React.forwardRef<
  HTMLButtonElement,
  React.ButtonHTMLAttributes<HTMLButtonElement> & VariantProps<typeof buttonVariants>
>(({ className, variant, size, type = 'button', ...props }, ref) => (
  <button ref={ref} type={type} className={cn(buttonVariants({ variant, size }), className)} {...props} />
));
Button.displayName = 'Button';
