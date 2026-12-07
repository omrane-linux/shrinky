import React from 'react';
import { getAllTools } from '@shrinkto/tools';
import { CopyConfigButton } from '@/components/CopyConfigButton';
import { buildPageMetadata } from '@/lib/seo';

export const metadata = buildPageMetadata({
  title: 'MCP Server for Claude & Cursor | ShrinkTo',
  description:
    'Connect ShrinkTo PDF and image compression tools to Claude, Cursor, and AI agents using the streamable-HTTP Model Context Protocol server.',
  path: '/mcp',
});

const MCP_CONFIG = `{
  "mcpServers": {
    "shrinkto": {
      "type": "streamable-http",
      "url": "https://api.shrinkto.dev/mcp",
      "headers": {
        "Authorization": "Bearer YOUR_SHRINKTO_API_KEY"
      }
    }
  }
}`;

export default function McpPage() {
  const tools = getAllTools();

  return (
    <div className="space-y-10">
      <div className="max-w-2xl space-y-2">
        <h1 className="font-heading text-[32px] font-bold sm:text-[42px]">
          Use ShrinkTo in Claude &amp; Cursor
        </h1>
        <p className="text-base text-[var(--text-muted)]">
          Remote streamable-HTTP MCP server generated from the same tool registry. Hosted API keys and accounts launch in Phase 2 — all web tools are free for everyone right now.
        </p>
      </div>

      <section className="space-y-3 rounded-[12px] border border-[var(--border-ink)] bg-[var(--bg-surface)] p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="font-heading text-lg font-bold">MCP client config</h2>
          <div className="flex items-center gap-2">
            <CopyConfigButton text={MCP_CONFIG} />
            <span className="inline-flex min-h-[44px] items-center rounded-[10px] border border-[var(--border-ink)] bg-[var(--bg-paper)] px-4 text-xs font-semibold text-[var(--text-muted)]">
              API keys coming in Phase 2
            </span>
          </div>
        </div>

        <pre className="font-mono-num overflow-x-auto rounded-[10px] border border-[var(--border-ink)] bg-[var(--bg-paper)] p-4 text-xs leading-relaxed text-[var(--text-ink)]">
          <code>{MCP_CONFIG}</code>
        </pre>
      </section>

      <section className="space-y-3">
        <h2 className="font-heading text-xl font-bold">Registered tools &amp; credit cost</h2>
        <div className="divide-y divide-[var(--border-ink)] rounded-[12px] border border-[var(--border-ink)] bg-[var(--bg-surface)]">
          {tools.map((tool) => (
            <div
              key={tool.id}
              className="flex flex-wrap items-center justify-between gap-2 px-4 py-3 text-sm"
            >
              <div>
                <span className="font-mono-num font-semibold text-[var(--text-ink)]">
                  {tool.id.replace(/-/g, '_')}
                </span>
                <p className="text-xs text-[var(--text-muted)]">{tool.benefit}</p>
              </div>
              <span className="font-mono-num text-xs text-[var(--text-muted)]">
                {tool.creditCost} {tool.creditCost === 1 ? 'credit' : 'credits'}
              </span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
