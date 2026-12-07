import React from 'react';
import type { Limit, Plan, PlanDefinition, RateLimitConfig } from '@shrinkto/types';

export interface PricingLimitGroupRow {
  id: string;
  label: string;
  limits: Record<Plan, Limit>;
}

export interface PricingTableProps {
  plans: PlanDefinition[];
  limitGroups: PricingLimitGroupRow[];
  rateLimits: Record<Plan, RateLimitConfig>;
  enterpriseCtaHref?: string;
}

function fmtMB(mb: number): string {
  if (mb >= 1000 && mb % 1000 === 0) return `${mb / 1000} GB`;
  return `${mb} MB`;
}

export function PricingTable({
  plans,
  limitGroups,
  rateLimits,
  enterpriseCtaHref = '#enterprise-contact',
}: PricingTableProps) {
  return (
    <div className="space-y-10">
      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-4">
        {plans.map((plan) => {
          const rate = rateLimits[plan.id];
          const primaryGroup = limitGroups[0]?.limits[plan.id];
          return (
            <div
              key={plan.id}
              className={[
                'flex flex-col justify-between rounded-[12px] border bg-[var(--bg-surface)] p-6',
                plan.highlight ? 'border-[var(--accent)]' : 'border-[var(--border-ink)]',
              ].join(' ')}
            >
              <div className="space-y-4">
                <div>
                  <h2 className="font-heading text-xl font-bold text-[var(--text-ink)]">
                    {plan.name}
                  </h2>
                  <p className="font-mono-num mt-2 text-3xl font-bold text-[var(--text-ink)]">
                    {plan.priceLabel}
                  </p>
                  <p className="text-xs text-[var(--text-muted)]">{plan.periodLabel}</p>
                </div>
                <p className="text-xs leading-relaxed text-[var(--text-muted)]">
                  {plan.description}
                </p>
                <ul className="space-y-2 text-sm text-[var(--text-muted)]">
                  {primaryGroup && (
                    <li>
                      • Up to{' '}
                      <span className="font-mono-num font-semibold text-[var(--text-ink)]">
                        {fmtMB(primaryGroup.perFileMB)}
                      </span>{' '}
                      per file ({primaryGroup.maxFiles} files / job)
                    </li>
                  )}
                  <li>
                    •{' '}
                    <span className="font-mono-num font-semibold text-[var(--text-ink)]">
                      {rate.jobsPerDay.toLocaleString()}
                    </span>{' '}
                    jobs / day ·{' '}
                    <span className="font-mono-num font-semibold text-[var(--text-ink)]">
                      {rate.dataPerDayGB} GB
                    </span>{' '}
                    / day
                  </li>
                  <li>
                    •{' '}
                    <span className="font-mono-num font-semibold text-[var(--text-ink)]">
                      {rate.concurrentJobs}
                    </span>{' '}
                    concurrent jobs
                  </li>
                  {plan.extras.map((extra) => (
                    <li key={extra}>• {extra}</li>
                  ))}
                </ul>
              </div>

              <a
                href={plan.ctaHref}
                className={[
                  'mt-6 inline-flex min-h-[48px] items-center justify-center rounded-[12px] px-4 text-sm font-semibold',
                  plan.highlight
                    ? 'bg-[var(--accent)] text-[var(--accent-ink)]'
                    : 'border border-[var(--border-ink-strong)] bg-[var(--bg-paper)] text-[var(--text-ink)] hover:bg-[var(--bg-subtle)]',
                ].join(' ')}
              >
                {plan.ctaLabel}
              </a>
            </div>
          );
        })}

        <div className="flex flex-col justify-between rounded-[12px] border border-[var(--border-ink)] bg-[var(--bg-surface)] p-6">
          <div className="space-y-4">
            <div>
              <h2 className="font-heading text-xl font-bold text-[var(--text-ink)]">
                Enterprise
              </h2>
              <p className="font-mono-num mt-2 text-3xl font-bold text-[var(--text-ink)]">
                Let&apos;s talk
              </p>
              <p className="text-xs text-[var(--text-muted)]">Custom team &amp; API volume</p>
            </div>
            <p className="text-xs leading-relaxed text-[var(--text-muted)]">
              Dedicated worker capacity, custom contracts, and SLA guarantees.
            </p>
            <ul className="space-y-2 text-sm text-[var(--text-muted)]">
              <li>• Custom API &amp; MCP call quotas</li>
              <li>• Volume licensing &amp; invoicing</li>
              <li>• Dedicated Account Manager &amp; SLA</li>
              <li>• SSO &amp; isolated worker pool</li>
            </ul>
          </div>
          <a
            href={enterpriseCtaHref}
            className="mt-6 inline-flex min-h-[48px] items-center justify-center rounded-[12px] border border-[var(--border-ink-strong)] bg-[var(--bg-paper)] px-4 text-sm font-semibold text-[var(--text-ink)] hover:bg-[var(--bg-subtle)]"
          >
            Contact sales
          </a>
        </div>
      </div>

      {/* Config-generated File Limits Table */}
      <section className="space-y-3 rounded-[12px] border border-[var(--border-ink)] bg-[var(--bg-surface)] p-5 sm:p-6">
        <div className="space-y-1">
          <h2 className="font-heading text-xl font-bold text-[var(--text-ink)]">
            File size &amp; batch limits by tool group
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            Generated directly from the runtime limits config. Free works with or without an account.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border-ink-strong)] text-xs uppercase tracking-wider text-[var(--text-muted)]">
                <th className="py-2.5 pr-4 font-semibold">Tool group</th>
                <th className="py-2.5 pr-4 font-semibold">Free per-file</th>
                <th className="py-2.5 pr-4 font-semibold">Free files</th>
                <th className="py-2.5 pr-4 font-semibold">Free job total</th>
                <th className="py-2.5 pr-4 font-semibold">Pro / Dev per-file</th>
                <th className="py-2.5 font-semibold">Pro / Dev files</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-ink)]">
              {limitGroups.map((group) => (
                <tr key={group.id}>
                  <td className="py-3 pr-4 font-medium text-[var(--text-ink)]">{group.label}</td>
                  <td className="font-mono-num py-3 pr-4">{fmtMB(group.limits.free.perFileMB)}</td>
                  <td className="font-mono-num py-3 pr-4">{group.limits.free.maxFiles}</td>
                  <td className="font-mono-num py-3 pr-4">{fmtMB(group.limits.free.perJobTotalMB)}</td>
                  <td className="font-mono-num py-3 pr-4">{fmtMB(group.limits.pro.perFileMB)}</td>
                  <td className="font-mono-num py-3">{group.limits.pro.maxFiles}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Config-generated Rate Limits Table */}
      <section className="space-y-3 rounded-[12px] border border-[var(--border-ink)] bg-[var(--bg-surface)] p-5 sm:p-6">
        <div className="space-y-1">
          <h2 className="font-heading text-xl font-bold text-[var(--text-ink)]">
            Rate limits &amp; daily budgets
          </h2>
          <p className="text-xs text-[var(--text-muted)]">
            Rate limits protect shared workers from automated abuse without blocking normal usage.
          </p>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--border-ink-strong)] text-xs uppercase tracking-wider text-[var(--text-muted)]">
                <th className="py-2.5 pr-4 font-semibold">Quota</th>
                <th className="py-2.5 pr-4 font-semibold">Free</th>
                <th className="py-2.5 pr-4 font-semibold">Pro</th>
                <th className="py-2.5 font-semibold">Developer</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border-ink)]">
              <tr>
                <td className="py-2.5 pr-4 text-[var(--text-muted)]">API requests / min</td>
                <td className="font-mono-num py-2.5 pr-4">{rateLimits.free.requestsPerMin}</td>
                <td className="font-mono-num py-2.5 pr-4">{rateLimits.pro.requestsPerMin}</td>
                <td className="font-mono-num py-2.5">{rateLimits.developer.requestsPerMin}</td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 text-[var(--text-muted)]">Uploads / min</td>
                <td className="font-mono-num py-2.5 pr-4">{rateLimits.free.uploadsPerMin}</td>
                <td className="font-mono-num py-2.5 pr-4">{rateLimits.pro.uploadsPerMin}</td>
                <td className="font-mono-num py-2.5">{rateLimits.developer.uploadsPerMin}</td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 text-[var(--text-muted)]">Jobs created / min</td>
                <td className="font-mono-num py-2.5 pr-4">{rateLimits.free.jobsPerMin}</td>
                <td className="font-mono-num py-2.5 pr-4">{rateLimits.pro.jobsPerMin}</td>
                <td className="font-mono-num py-2.5">{rateLimits.developer.jobsPerMin}</td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 text-[var(--text-muted)]">Concurrent jobs</td>
                <td className="font-mono-num py-2.5 pr-4">{rateLimits.free.concurrentJobs}</td>
                <td className="font-mono-num py-2.5 pr-4">{rateLimits.pro.concurrentJobs}</td>
                <td className="font-mono-num py-2.5">{rateLimits.developer.concurrentJobs}</td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 text-[var(--text-muted)]">Jobs / day</td>
                <td className="font-mono-num py-2.5 pr-4">{rateLimits.free.jobsPerDay.toLocaleString()}</td>
                <td className="font-mono-num py-2.5 pr-4">{rateLimits.pro.jobsPerDay.toLocaleString()}</td>
                <td className="font-mono-num py-2.5">{rateLimits.developer.jobsPerDay.toLocaleString()}</td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 text-[var(--text-muted)]">Data processed / day</td>
                <td className="font-mono-num py-2.5 pr-4">{rateLimits.free.dataPerDayGB} GB</td>
                <td className="font-mono-num py-2.5 pr-4">{rateLimits.pro.dataPerDayGB} GB</td>
                <td className="font-mono-num py-2.5">{rateLimits.developer.dataPerDayGB} GB</td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 text-[var(--text-muted)]">Worker CPU budget / day</td>
                <td className="font-mono-num py-2.5 pr-4">{rateLimits.free.cpuSecondsPerDay.toLocaleString()} s</td>
                <td className="font-mono-num py-2.5 pr-4">{rateLimits.pro.cpuSecondsPerDay.toLocaleString()} s</td>
                <td className="font-mono-num py-2.5">{rateLimits.developer.cpuSecondsPerDay.toLocaleString()} s</td>
              </tr>
              <tr>
                <td className="py-2.5 pr-4 text-[var(--text-muted)]">Job timeout</td>
                <td className="font-mono-num py-2.5 pr-4">{rateLimits.free.jobTimeoutSec} s</td>
                <td className="font-mono-num py-2.5 pr-4">{rateLimits.pro.jobTimeoutSec} s</td>
                <td className="font-mono-num py-2.5">{rateLimits.developer.jobTimeoutSec} s</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
