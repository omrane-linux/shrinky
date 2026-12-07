'use client';

import React from 'react';
import {
  ArrowUpRight,
  Code2,
  Crop,
  EyeOff,
  FileArchive,
  FileCheck2,
  FileCode2,
  FileSpreadsheet,
  FileText,
  GitCompare,
  Hash,
  Image as ImageIcon,
  Layers,
  Lock,
  Maximize2,
  Minimize2,
  PenLine,
  Presentation,
  Repeat,
  RotateCw,
  Scaling,
  ScanLine,
  ScanText,
  Scissors,
  SlidersHorizontal,
  Stamp,
  Unlock,
  Wrench,
} from 'lucide-react';
import type { ToolDef, ToolGroup } from '@shrinkto/types';

function pickToolIcon(id: string) {
  switch (id) {
    case 'compress-image':
      return ImageIcon;
    case 'resize-image':
      return Scaling;
    case 'crop-image':
    case 'crop-pdf':
      return Crop;
    case 'rotate-image':
    case 'rotate-pdf':
      return RotateCw;
    case 'convert-image':
    case 'pdf-to-word':
    case 'pdf-to-jpg':
    case 'docx-to-pdf':
      return Repeat;
    case 'pdf-to-powerpoint':
    case 'pptx-to-pdf':
      return Presentation;
    case 'pdf-to-excel':
    case 'xlsx-to-pdf':
      return FileSpreadsheet;
    case 'image-to-pdf':
    case 'compress-pdf':
      return FileText;
    case 'merge-pdf':
    case 'organize-pdf':
      return Layers;
    case 'split-pdf':
      return Scissors;
    case 'compress-docx':
      return FileArchive;
    case 'edit-pdf':
      return PenLine;
    case 'sign-pdf':
      return PenLine;
    case 'watermark-pdf':
    case 'watermark-image':
      return Stamp;
    case 'unlock-pdf':
      return Unlock;
    case 'protect-pdf':
      return Lock;
    case 'html-to-pdf':
      return Code2;
    case 'pdf-to-pdfa':
      return FileCheck2;
    case 'repair-pdf':
      return Wrench;
    case 'page-numbers-pdf':
      return Hash;
    case 'scan-to-pdf':
      return ScanLine;
    case 'ocr-pdf':
      return ScanText;
    case 'compare-pdf':
      return GitCompare;
    case 'redact-pdf':
    case 'blur-face-image':
      return EyeOff;
    case 'pdf-to-markdown':
      return FileCode2;
    case 'remove-background':
      return SlidersHorizontal;
    case 'upscale-image':
      return Maximize2;
    default:
      return Minimize2;
  }
}

const BADGE_STYLES: Record<NonNullable<ToolDef['badgeTone']>, string> = {
  vermilion: 'bg-[#FDECE6] text-[#C83711] border-[#E8481C]/20',
  emerald: 'bg-[#E7F5ED] text-[#166D3B] border-[#1F8A4C]/20',
  cobalt: 'bg-[#E8F0FB] text-[#1E4E9E] border-[#2563EB]/20',
  amber: 'bg-[#FEF4E4] text-[#9A5E10] border-[#D97706]/20',
  plum: 'bg-[#F3EAF6] text-[#6E2C83] border-[#7E3AF2]/20',
  slate: 'bg-[#EFECE6] text-[#3F3A33] border-[#16130F]/15',
};

export type ToolCardItem = Pick<
  ToolDef,
  'id' | 'name' | 'benefit' | 'group' | 'badgeTone' | 'acceptLabel' | 'clientSide' | 'status'
>;

export interface ToolCardProps {
  tool: ToolCardItem;
  href: string;
}

export function ToolCard({ tool, href }: ToolCardProps) {
  const Icon = pickToolIcon(tool.id);
  const badgeClass = BADGE_STYLES[tool.badgeTone ?? 'vermilion'];
  const isComingSoon = tool.status === 'coming-soon';

  return (
    <a
      href={href}
      className={[
        'group flex flex-col rounded-[12px] border border-[var(--border-ink)] bg-[var(--bg-surface)] p-4 transition-all duration-150',
        isComingSoon
          ? 'opacity-80 hover:border-[var(--border-ink-strong)]'
          : 'hover:border-[var(--text-ink)] hover:bg-[#FFFFFF]',
      ].join(' ')}
    >
      <div className="mb-3 flex items-start justify-between gap-2">
        <div
          className={`flex h-10 w-10 items-center justify-center rounded-[10px] border ${badgeClass}`}
        >
          <Icon className="h-5 w-5" aria-hidden="true" />
        </div>

        {isComingSoon && (
          <span className="rounded-full border border-[var(--border-ink-strong)] bg-[var(--bg-paper)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-muted)]">
            Coming soon
          </span>
        )}
      </div>

      <h3 className="font-heading flex items-center gap-1 text-base font-semibold text-[var(--text-ink)]">
        <span>{tool.name}</span>
        {!isComingSoon && (
          <ArrowUpRight
            className="h-4 w-4 opacity-30 transition-opacity group-hover:opacity-100"
            aria-hidden="true"
          />
        )}
      </h3>
      <p className="mt-1.5 text-xs leading-relaxed text-[var(--text-muted)]">
        {tool.benefit}
      </p>
    </a>
  );
}

export interface ToolGridProps {
  tools: ToolCardItem[];
}

export function ToolGrid({ tools }: ToolGridProps) {
  return (
    <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {tools.map((tool) => (
        <ToolCard key={tool.id} tool={tool} href={`/${tool.id}`} />
      ))}
    </div>
  );
}

export interface ToolSectionGridProps {
  id: string;
  title: string;
  subtitle: string;
  tools: ToolCardItem[];
  groups: ToolGroup[];
}

export function ToolSectionGrid({
  id,
  title,
  subtitle,
  tools,
  groups,
}: ToolSectionGridProps) {
  const [selectedGroup, setSelectedGroup] = React.useState<'All' | ToolGroup>('All');

  const visibleTools = React.useMemo(() => {
    if (selectedGroup === 'All') return tools;
    return tools.filter((t) => t.group === selectedGroup);
  }, [tools, selectedGroup]);

  return (
    <section id={id} className="space-y-5 scroll-mt-20">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div className="space-y-1">
          <h2 className="font-heading text-2xl font-bold text-[var(--text-ink)] sm:text-[28px]">
            {title}
          </h2>
          <p className="text-sm text-[var(--text-muted)]">{subtitle}</p>
        </div>
        <span className="font-mono-num text-xs text-[var(--text-muted)]">
          {visibleTools.length} {visibleTools.length === 1 ? 'service' : 'services'}
        </span>
      </div>

      {/* Category filter pills */}
      <div className="flex flex-wrap gap-2" role="tablist" aria-label={`${title} categories`}>
        {(['All', ...groups] as const).map((group) => {
          const active = selectedGroup === group;
          return (
            <button
              key={group}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSelectedGroup(group)}
              className={[
                'min-h-[40px] rounded-full border px-4 text-xs font-medium transition-colors duration-150',
                active
                  ? 'border-[var(--text-ink)] bg-[var(--text-ink)] text-[var(--bg-paper)]'
                  : 'border-[var(--border-ink-strong)] bg-[var(--bg-surface)] text-[var(--text-ink)] hover:border-[var(--text-ink)]',
              ].join(' ')}
            >
              {group}
            </button>
          );
        })}
      </div>

      <ToolGrid tools={visibleTools} />
    </section>
  );
}
