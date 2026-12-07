import React from 'react';
import type { ToolPreset } from '@shrinkto/types';

export interface PresetChipsProps {
  presets: ToolPreset[];
  selectedPresetId: string | 'custom';
  customTargetKB: string;
  onSelectPreset: (preset: ToolPreset) => void;
  onSelectCustom: (kbValue: string) => void;
  allowCustomKB?: boolean;
  disabled?: boolean;
}

export function PresetChips({
  presets,
  selectedPresetId,
  customTargetKB,
  onSelectPreset,
  onSelectCustom,
  allowCustomKB = true,
  disabled = false,
}: PresetChipsProps) {
  const [showCustomInput, setShowCustomInput] = React.useState(selectedPresetId === 'custom');
  const [draftKB, setDraftKB] = React.useState(customTargetKB || '150');

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2" role="group" aria-label="Target presets">
        {presets.map((preset) => {
          const active = selectedPresetId === preset.id;
          return (
            <button
              key={preset.id}
              type="button"
              disabled={disabled}
              aria-pressed={active}
              onClick={() => {
                setShowCustomInput(false);
                onSelectPreset(preset);
              }}
              className={[
                'min-h-[48px] rounded-[12px] border px-4 py-2 text-sm font-medium transition-colors duration-150',
                'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--accent)]',
                active
                  ? 'border-[var(--text-ink)] bg-[var(--text-ink)] text-[var(--bg-paper)]'
                  : 'border-[var(--border-ink-strong)] bg-[var(--bg-surface)] text-[var(--text-ink)] hover:bg-[var(--bg-subtle)]',
                disabled ? 'opacity-50 cursor-not-allowed' : '',
              ].join(' ')}
            >
              {preset.label}
            </button>
          );
        })}

        {allowCustomKB && (
          <button
            type="button"
            disabled={disabled}
            aria-pressed={selectedPresetId === 'custom'}
            onClick={() => setShowCustomInput(true)}
            className={[
              'min-h-[48px] rounded-[12px] border px-4 py-2 text-sm font-medium transition-colors duration-150',
              selectedPresetId === 'custom' || showCustomInput
                ? 'border-[var(--text-ink)] bg-[var(--text-ink)] text-[var(--bg-paper)]'
                : 'border-[var(--border-ink-strong)] bg-[var(--bg-surface)] text-[var(--text-ink)] hover:bg-[var(--bg-subtle)]',
            ].join(' ')}
          >
            Custom KB
          </button>
        )}
      </div>

      {allowCustomKB && showCustomInput && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSelectCustom(draftKB);
          }}
          className="flex flex-wrap items-center gap-2 rounded-[12px] border border-[var(--border-ink)] bg-[var(--bg-surface)] p-3"
        >
          <label htmlFor="custom-kb-input" className="text-sm font-medium text-[var(--text-ink)]">
            Target size (KB):
          </label>
          <input
            id="custom-kb-input"
            type="number"
            min={5}
            max={25000}
            value={draftKB}
            onChange={(e) => setDraftKB(e.target.value)}
            className="font-mono-num h-11 w-28 rounded-[8px] border border-[var(--border-ink-strong)] bg-[var(--bg-paper)] px-3 text-sm text-[var(--text-ink)]"
          />
          <button
            type="submit"
            disabled={disabled}
            className="min-h-[44px] rounded-[10px] bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--accent-ink)]"
          >
            Shrink to {draftKB || '?'} KB
          </button>
        </form>
      )}
    </div>
  );
}
