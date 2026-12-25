import type { ReactNode } from 'react';
import { BrandMark } from '@/components/ui/brand-mark';

/** A whole page that only has something to say (not found, no connection) and a way on. */
export function PageNotice({
  brand,
  title,
  description,
  children,
}: {
  brand: string;
  title: string;
  description: string;
  children: ReactNode;
}) {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-sm flex-col items-center justify-center gap-6 px-4 py-10 text-center">
      <p className="flex items-center gap-3 text-title text-primary">
        <BrandMark />
        {brand}
      </p>
      <div className="grid gap-2">
        <h1 className="text-title">{title}</h1>
        <p className="text-body text-muted-foreground">{description}</p>
      </div>
      <div className="grid w-full gap-2">{children}</div>
    </main>
  );
}
