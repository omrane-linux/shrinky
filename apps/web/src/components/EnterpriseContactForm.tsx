'use client';

import React from 'react';
import Link from 'next/link';
import { Check, CheckCircle2 } from 'lucide-react';
import { EnterpriseInquirySchema, type EnterpriseInquiry } from '@shrinkto/types';

const INITIAL_FORM: EnterpriseInquiry = {
  firstName: '',
  lastName: '',
  workEmail: '',
  companyName: '',
  licenseCount: '10-25',
  platform: 'all',
  notes: '',
  marketingConsent: false,
};

export function EnterpriseContactForm() {
  const [form, setForm] = React.useState<EnterpriseInquiry>(INITIAL_FORM);
  const [submitting, setSubmitting] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const [submittedRef, setSubmittedRef] = React.useState<{
    referenceId: string;
    companyName: string;
  } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const parsed = EnterpriseInquirySchema.safeParse(form);
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message ?? 'Please fill in all required fields.');
      return;
    }

    setSubmitting(true);
    try {
      const response = await fetch('/api/enterprise-contact', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(parsed.data),
      });
      const data = (await response.json()) as {
        ok?: boolean;
        referenceId?: string;
        companyName?: string;
        error?: string;
      };
      if (!response.ok || !data.ok || !data.referenceId) {
        setError(data.error ?? 'Could not submit inquiry. Please try again.');
        return;
      }

      setSubmittedRef({
        referenceId: data.referenceId,
        companyName: data.companyName ?? parsed.data.companyName,
      });
    } catch {
      setError('Network error while submitting inquiry. Please try again.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <section
      id="enterprise-contact"
      aria-labelledby="enterprise-contact-heading"
      className="scroll-mt-20 rounded-[16px] border border-[var(--border-ink)] bg-[#F5EFE8] p-6 sm:p-10"
    >
      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-12 lg:gap-10">
        {/* Left value summary */}
        <div className="space-y-5 lg:col-span-5 lg:pt-4">
          <div className="space-y-2.5">
            <p className="font-mono-num text-xs font-semibold uppercase tracking-wider text-[var(--accent)]">
              Enterprise
            </p>
            <h2
              id="enterprise-contact-heading"
              className="font-heading text-[28px] leading-[1.15] font-bold text-[var(--text-ink)] sm:text-[34px]"
            >
              Let&apos;s find the right plan for your team
            </h2>
            <p className="text-sm leading-relaxed text-[var(--text-muted)]">
              One platform for every PDF and image workflow in your organization, with the security, deployment options, and procurement terms enterprise teams need.
            </p>
          </div>

          <ul className="space-y-3 text-sm text-[var(--text-ink)]">
            <li className="flex items-start gap-2.5">
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-[var(--success)]" aria-hidden="true" />
              <span>Volume pricing that scales with your headcount and API volume</span>
            </li>
            <li className="flex items-start gap-2.5">
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-[var(--success)]" aria-hidden="true" />
              <span>Web tools, REST API, or remote MCP server deployment</span>
            </li>
            <li className="flex items-start gap-2.5">
              <Check className="mt-0.5 h-4 w-4 shrink-0 text-[var(--success)]" aria-hidden="true" />
              <span>SSO, custom retention policies, and dedicated support</span>
            </li>
          </ul>
        </div>

        {/* Right form card */}
        <div className="rounded-[14px] border border-[var(--border-ink)] bg-[var(--bg-surface)] p-5 sm:p-7 lg:col-span-7">
          {submittedRef ? (
            <div className="space-y-4 py-6">
              <div className="flex items-center gap-2.5">
                <CheckCircle2 className="h-6 w-6 text-[var(--success)]" aria-hidden="true" />
                <h3 className="font-heading text-xl font-bold text-[var(--text-ink)]">
                  Request received
                </h3>
              </div>
              <p className="text-sm leading-relaxed text-[var(--text-muted)]">
                We logged your Enterprise inquiry for{' '}
                <strong className="text-[var(--text-ink)]">{submittedRef.companyName}</strong>{' '}
                (reference{' '}
                <span className="font-mono-num font-semibold text-[var(--text-ink)]">
                  {submittedRef.referenceId}
                </span>
                ).
              </p>
              <button
                type="button"
                onClick={() => {
                  setSubmittedRef(null);
                  setForm(INITIAL_FORM);
                }}
                className="inline-flex min-h-[44px] items-center rounded-[10px] border border-[var(--border-ink-strong)] bg-[var(--bg-paper)] px-4 text-sm font-medium text-[var(--text-ink)] hover:bg-[var(--bg-subtle)]"
              >
                Send another inquiry
              </button>
            </div>
          ) : (
            <form onSubmit={(e) => void handleSubmit(e)} className="space-y-4" noValidate>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label
                    htmlFor="ent-first-name"
                    className="block text-xs font-semibold text-[var(--text-ink)]"
                  >
                    First Name<span className="text-[var(--accent)]">*</span>
                  </label>
                  <input
                    id="ent-first-name"
                    name="firstName"
                    type="text"
                    required
                    placeholder="First Name"
                    value={form.firstName}
                    onChange={(e) => setForm((p) => ({ ...p, firstName: e.target.value }))}
                    className="h-11 w-full rounded-[8px] border border-[var(--border-ink-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-ink)] placeholder:text-[var(--text-muted)]/70 focus:border-[var(--text-ink)] focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="ent-last-name"
                    className="block text-xs font-semibold text-[var(--text-ink)]"
                  >
                    Last Name<span className="text-[var(--accent)]">*</span>
                  </label>
                  <input
                    id="ent-last-name"
                    name="lastName"
                    type="text"
                    required
                    placeholder="Last Name"
                    value={form.lastName}
                    onChange={(e) => setForm((p) => ({ ...p, lastName: e.target.value }))}
                    className="h-11 w-full rounded-[8px] border border-[var(--border-ink-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-ink)] placeholder:text-[var(--text-muted)]/70 focus:border-[var(--text-ink)] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label
                    htmlFor="ent-work-email"
                    className="block text-xs font-semibold text-[var(--text-ink)]"
                  >
                    Work Email<span className="text-[var(--accent)]">*</span>
                  </label>
                  <input
                    id="ent-work-email"
                    name="workEmail"
                    type="email"
                    required
                    placeholder="you@company.com"
                    value={form.workEmail}
                    onChange={(e) => setForm((p) => ({ ...p, workEmail: e.target.value }))}
                    className="h-11 w-full rounded-[8px] border border-[var(--border-ink-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-ink)] placeholder:text-[var(--text-muted)]/70 focus:border-[var(--text-ink)] focus:outline-none"
                  />
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="ent-company-name"
                    className="block text-xs font-semibold text-[var(--text-ink)]"
                  >
                    Company Name<span className="text-[var(--accent)]">*</span>
                  </label>
                  <input
                    id="ent-company-name"
                    name="companyName"
                    type="text"
                    required
                    placeholder="Company Name"
                    value={form.companyName}
                    onChange={(e) => setForm((p) => ({ ...p, companyName: e.target.value }))}
                    className="h-11 w-full rounded-[8px] border border-[var(--border-ink-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-ink)] placeholder:text-[var(--text-muted)]/70 focus:border-[var(--text-ink)] focus:outline-none"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div className="space-y-1.5">
                  <label
                    htmlFor="ent-license-count"
                    className="block text-xs font-semibold text-[var(--text-ink)]"
                  >
                    How many licenses do you need?<span className="text-[var(--accent)]">*</span>
                  </label>
                  <select
                    id="ent-license-count"
                    name="licenseCount"
                    value={form.licenseCount}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        licenseCount: e.target.value as EnterpriseInquiry['licenseCount'],
                      }))
                    }
                    className="h-11 w-full rounded-[8px] border border-[var(--border-ink-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-ink)] focus:border-[var(--text-ink)] focus:outline-none"
                  >
                    <option value="10-25">10 – 25 licenses</option>
                    <option value="26-100">26 – 100 licenses</option>
                    <option value="101-500">101 – 500 licenses</option>
                    <option value="500+">500+ licenses</option>
                  </select>
                </div>

                <div className="space-y-1.5">
                  <label
                    htmlFor="ent-platform"
                    className="block text-xs font-semibold text-[var(--text-ink)]"
                  >
                    Where will your team use ShrinkTo?<span className="text-[var(--accent)]">*</span>
                  </label>
                  <select
                    id="ent-platform"
                    name="platform"
                    value={form.platform}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        platform: e.target.value as EnterpriseInquiry['platform'],
                      }))
                    }
                    className="h-11 w-full rounded-[8px] border border-[var(--border-ink-strong)] bg-[var(--bg-surface)] px-3 text-sm text-[var(--text-ink)] focus:border-[var(--text-ink)] focus:outline-none"
                  >
                    <option value="all">Web, REST API &amp; MCP</option>
                    <option value="web">Web workspace</option>
                    <option value="api">REST API &amp; workers</option>
                    <option value="mcp">MCP server (Claude / Cursor)</option>
                  </select>
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="ent-notes"
                  className="block text-xs font-semibold text-[var(--text-ink)]"
                >
                  Anything else we should know?<span className="text-[var(--accent)]">*</span>
                </label>
                <textarea
                  id="ent-notes"
                  name="notes"
                  required
                  rows={4}
                  placeholder="Specific use cases, integrations, security requirements, questions about pricing..."
                  value={form.notes}
                  onChange={(e) => setForm((p) => ({ ...p, notes: e.target.value }))}
                  className="w-full rounded-[8px] border border-[var(--border-ink-strong)] bg-[var(--bg-surface)] p-3 text-sm text-[var(--text-ink)] placeholder:text-[var(--text-muted)]/70 focus:border-[var(--text-ink)] focus:outline-none"
                />
              </div>

              <label className="flex cursor-pointer items-start gap-2.5 text-xs text-[var(--text-muted)]">
                <input
                  type="checkbox"
                  checked={form.marketingConsent}
                  onChange={(e) =>
                    setForm((p) => ({ ...p, marketingConsent: e.target.checked }))
                  }
                  className="mt-0.5 h-4 w-4 rounded border-[var(--border-ink-strong)] accent-[var(--accent)]"
                />
                <span>
                  I agree to receive communications from ShrinkTo and can opt out anytime.
                </span>
              </label>

              <p className="text-xs text-[var(--text-muted)]">
                By submitting, you agree to ShrinkTo&apos;s{' '}
                <Link href="/privacy" className="text-[var(--text-ink)] underline underline-offset-2">
                  Privacy Policy
                </Link>{' '}
                and{' '}
                <Link href="/terms" className="text-[var(--text-ink)] underline underline-offset-2">
                  Terms &amp; Conditions
                </Link>
                .
              </p>

              {error && (
                <p role="alert" className="rounded-[8px] border border-[var(--error)]/40 bg-[var(--error-bg)] px-3 py-2 text-xs font-medium text-[var(--error)]">
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="inline-flex min-h-[48px] items-center justify-center rounded-[10px] bg-[var(--accent)] px-6 text-sm font-semibold text-white transition-opacity hover:opacity-90 disabled:opacity-50"
              >
                {submitting ? 'Sending...' : 'Contact sales'}
              </button>
            </form>
          )}
        </div>
      </div>
    </section>
  );
}
