import * as React from 'react';
import { cn } from '../../lib/utils';

type Props = React.HTMLAttributes<HTMLDivElement>;

export function Card({ className, ...props }: Props) {
  return <div className={cn('rounded-2xl border border-[#ececf1] bg-card text-foreground shadow-[0_1px_2px_rgba(16,24,40,.04),0_4px_14px_rgba(16,24,40,.04)]', className)} {...props} />;
}

export function CardHeader({ className, ...props }: Props) {
  return <div className={cn('mx-6 flex flex-col gap-0.5 border-b border-[#ececf1] px-0 pt-5 pb-4', className)} {...props} />;
}

export function CardTitle({ className, ...props }: React.HTMLAttributes<HTMLHeadingElement>) {
  return <h2 className={cn('m-0 text-[17px] leading-[22px] font-bold tracking-[-0.015em]', className)} {...props} />;
}

export function CardDescription({ className, ...props }: React.HTMLAttributes<HTMLParagraphElement>) {
  return <p className={cn('m-0 text-[13px] text-muted-foreground', className)} {...props} />;
}

export function CardEyebrow({ className, ...props }: React.HTMLAttributes<HTMLDivElement>) {
  return <div className={cn('text-[13px] leading-[18px] text-[#86868b]', className)} {...props} />;
}

export function CardContent({ className, ...props }: Props) {
  return <div className={cn('px-6 pt-4 pb-5', className)} {...props} />;
}
