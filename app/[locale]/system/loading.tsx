import { PageShell } from '@/components/layout/BentoGrid';

export default function SystemLoading() {
  return (
    <PageShell>
      <div role="status" aria-busy="true" className="space-y-10">
        <div className="border-b border-hairline pb-8">
          <div className="h-3 w-36 rounded bg-surface-raised" />
          <div className="mt-3 h-10 w-72 max-w-full rounded bg-surface-raised" />
          <div className="mt-3 h-4 w-96 max-w-full rounded bg-surface-raised" />
        </div>
        <div className="h-[420px] w-full rounded-[var(--radius-lg)] border border-hairline bg-surface" />
        <div className="space-y-3">
          <div className="h-6 w-52 rounded bg-surface-raised" />
          <div className="h-44 w-full rounded-[var(--radius-lg)] border border-hairline bg-surface" />
        </div>
      </div>
    </PageShell>
  );
}
