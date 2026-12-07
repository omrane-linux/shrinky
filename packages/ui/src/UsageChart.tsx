import React from 'react';
import type { UsageSummary } from '@shrinkto/types';

export interface UsageChartProps {
  usage: UsageSummary;
}

function MeterRow({
  label,
  usedLabel,
  limitLabel,
  ratio,
}: {
  label: string;
  usedLabel: string;
  limitLabel: string;
  ratio: number;
}) {
  const clamped = Math.max(0, Math.min(100, Math.round(ratio * 100)));
  return (
    <div className="space-y-1.5">
      <div className="flex items-baseline justify-between gap-2 text-sm">
        <span className="font-medium text-[var(--text-ink)]">{label}</span>
        <span className="font-mono-num text-xs text-[var(--text-muted)]">
          {usedLabel} / {limitLabel}
        </span>
      </div>
      <div className="h-2.5 w-full overflow-hidden rounded-full border border-[var(--border-ink)] bg-[var(--bg-paper)]">
        <div
          className="h-full bg-[var(--accent)] transition-[width] duration-200"
          style={{ width: `${clamped}%` }}
        />
      </div>
    </div>
  );
}

export function UsageChart({ usage }: UsageChartProps) {
  const dataLimitMB = usage.dailyDataLimitGB * 1024;
  return (
    <section className="space-y-4 rounded-[12px] border border-[var(--border-ink)] bg-[var(--bg-surface)] p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-heading text-xl font-bold text-[var(--text-ink)]">Daily usage</h2>
          <p className="text-xs text-[var(--text-muted)]">
            Active plan:{' '}
            <span className="font-mono-num font-semibold uppercase text-[var(--text-ink)]">
              {usage.plan}
            </span>
          </p>
        </div>
        <span className="font-mono-num rounded-[8px] border border-[var(--border-ink)] bg-[var(--bg-paper)] px-3 py-1.5 text-xs text-[var(--text-ink)]">
          {usage.monthlyCreditsUsed} credits this month
        </span>
      </div>

      <div className="space-y-3">
        <MeterRow
          label="Jobs today"
          usedLabel={String(usage.dailyJobsUsed)}
          limitLabel={String(usage.dailyJobsLimit)}
          ratio={usage.dailyJobsLimit > 0 ? usage.dailyJobsUsed / usage.dailyJobsLimit : 0}
        />
        <MeterRow
          label="Data processed today"
          usedLabel={`${usage.dailyDataUsedMB} MB`}
          limitLabel={`${usage.dailyDataLimitGB} GB`}
          ratio={dataLimitMB > 0 ? usage.dailyDataUsedMB / dataLimitMB : 0}
        />
        <MeterRow
          label="Worker CPU budget"
          usedLabel={`${usage.dailyCpuSecondsUsed} s`}
          limitLabel={`${usage.dailyCpuSecondsLimit} s`}
          ratio={
            usage.dailyCpuSecondsLimit > 0
              ? usage.dailyCpuSecondsUsed / usage.dailyCpuSecondsLimit
              : 0
          }
        />
      </div>
    </section>
  );
}
