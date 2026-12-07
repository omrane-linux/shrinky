'use client';

import React from 'react';
import Link from 'next/link';
import { RATE_LIMITS, buildPlanLimitsForApi, formatMB, getMaxPerFileMB } from '@shrinkto/tools';
import type { ApiKeySummary, UsageSummary } from '@shrinkto/types';
import { ApiKeyManager, Toast, UsageChart } from '@shrinkto/ui';

function createInitialUsage(): UsageSummary {
  const plan = 'free';
  const rate = RATE_LIMITS[plan];
  return {
    plan,
    dailyJobsUsed: 0,
    dailyJobsLimit: rate.jobsPerDay,
    dailyDataUsedMB: 0,
    dailyDataLimitGB: rate.dataPerDayGB,
    dailyCpuSecondsUsed: 0,
    dailyCpuSecondsLimit: rate.cpuSecondsPerDay,
    monthlyCreditsUsed: 0,
    limits: buildPlanLimitsForApi(plan),
  };
}

export function DashboardClient() {
  const [usage] = React.useState<UsageSummary>(createInitialUsage);
  const [keys, setKeys] = React.useState<ApiKeySummary[]>([]);
  const [revealedSecret, setRevealedSecret] = React.useState<string | null>(null);
  const [toastMsg, setToastMsg] = React.useState<string | null>(null);

  const handleCreateKey = (label: string) => {
    const id = `key_${Math.random().toString(36).slice(2, 10)}`;
    const randomPart = `${Math.random().toString(36).slice(2, 12)}${Math.random().toString(36).slice(2, 12)}`;
    const fullSecret = `sk_shrink_${randomPart}`;
    const next: ApiKeySummary = {
      id,
      label,
      prefix: fullSecret.slice(0, 14),
      createdAt: new Date().toISOString(),
      lastUsedAt: null,
      revokedAt: null,
    };
    setKeys((prev) => [next, ...prev]);
    setRevealedSecret(fullSecret);
    setToastMsg(`Created API key "${label}".`);
  };

  const handleRevokeKey = (id: string) => {
    setKeys((prev) =>
      prev.map((k) => (k.id === id ? { ...k, revokedAt: new Date().toISOString() } : k)),
    );
    setRevealedSecret(null);
    setToastMsg('API key revoked.');
  };

  return (
    <div className="space-y-6">
      {toastMsg && (
        <Toast tone="success" message={toastMsg} onDismiss={() => setToastMsg(null)} />
      )}

      <UsageChart usage={usage} />

      <ApiKeyManager
        keys={keys}
        revealedSecret={revealedSecret}
        onCreateKey={handleCreateKey}
        onRevokeKey={handleRevokeKey}
      />

      <section className="flex flex-wrap items-center justify-between gap-4 rounded-[12px] border border-[var(--border-ink)] bg-[var(--bg-surface)] p-5">
        <div className="space-y-1">
          <h2 className="font-heading text-lg font-bold text-[var(--text-ink)]">
            Need up to {formatMB(getMaxPerFileMB('pro'))} per file or 5,000+ API calls?
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            Compare Free, Pro, and Developer limits generated from the live quota config.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <Link
            href="/pricing"
            className="inline-flex min-h-[44px] items-center rounded-[10px] bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--accent-ink)]"
          >
            View plans
          </Link>
          <Link
            href="/mcp"
            className="inline-flex min-h-[44px] items-center rounded-[10px] border border-[var(--border-ink-strong)] bg-[var(--bg-paper)] px-4 text-sm font-medium text-[var(--text-ink)]"
          >
            MCP setup
          </Link>
        </div>
      </section>
    </div>
  );
}
