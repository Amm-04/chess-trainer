import { Skeleton } from '../kit/Skeleton';

/** Placeholders in each page's shape, shown while its code or data loads. */

export function ReviewSkeleton() {
  return (
    <div aria-label="Loading game"
      className="mx-auto grid w-full max-w-[1320px] gap-5 p-4 md:gap-6 md:p-6 xl:grid-cols-[minmax(0,1fr)_24rem] xl:gap-8">
      <div className="mx-auto flex w-full flex-col gap-3 md:max-w-[calc(100dvh-11rem)] xl:mx-0 xl:justify-self-end">
        <Skeleton className="h-7 w-56" />
        <Skeleton className="aspect-square w-full" />
      </div>
      <div className="flex flex-col gap-4">
        <Skeleton className="h-28" /><Skeleton className="h-40" /><Skeleton className="h-48" />
      </div>
    </div>
  );
}

export function LibrarySkeleton() {
  return (
    <div aria-label="Loading library" className="mx-auto flex w-full max-w-4xl flex-col gap-5 px-4 py-6 md:px-6">
      <Skeleton className="h-8 w-32" />
      <Skeleton className="h-10" />
      <div className="flex flex-col gap-2">{[0, 1, 2].map(i => <Skeleton key={i} className="h-16" />)}</div>
    </div>
  );
}

export function AccountSkeleton() {
  return (
    <div aria-label="Loading account" className="mx-auto flex max-w-5xl flex-col gap-4 px-4 py-6 md:px-8 md:py-10">
      <Skeleton className="h-8 w-40" />
      <div className="grid gap-4 md:grid-cols-2"><Skeleton className="h-40" /><Skeleton className="h-40" /></div>
      <Skeleton className="h-64" />
    </div>
  );
}

export function SettingsSkeleton() {
  return (
    <div aria-label="Loading settings" className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-4 py-6 md:px-6">
      <Skeleton className="h-8 w-32" />
      {[0, 1, 2].map(i => <Skeleton key={i} className="h-36" />)}
    </div>
  );
}
