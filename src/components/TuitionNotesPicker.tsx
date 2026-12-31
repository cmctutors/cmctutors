import React, { useMemo, useState } from 'react';
import { Check } from 'lucide-react';
import { PRESET_TUITION_NOTES } from '../data/seed';
import { composeTuitionNotes, splitPresetAndCustomNotes } from '../utils/rules';

interface TuitionNotesPickerProps {
  value: string;
  onChange: (next: string) => void;
  label?: string;
}

export const TuitionNotesPicker: React.FC<TuitionNotesPickerProps> = ({
  value,
  onChange,
  label = 'Tutor Requirements & Comments (Pre-selected)',
}) => {
  const parsed = useMemo(
    () => splitPresetAndCustomNotes(value, PRESET_TUITION_NOTES),
    [value]
  );
  const [customDraft, setCustomDraft] = useState<string | null>(null);
  const effectiveCustom = customDraft !== null ? customDraft : parsed.custom;

  const togglePreset = (preset: string) => {
    const exists = parsed.selected.includes(preset);
    const nextSelected = exists
      ? parsed.selected.filter((item) => item !== preset)
      : [...parsed.selected, preset];
    onChange(composeTuitionNotes(nextSelected, effectiveCustom));
  };

  const handleCustomChange = (nextCustom: string) => {
    setCustomDraft(nextCustom);
    onChange(composeTuitionNotes(parsed.selected, nextCustom));
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <label className="text-xs font-medium text-[var(--ink-secondary)]">
          {label}
        </label>
        {parsed.selected.length > 0 && (
          <span className="text-[11px] font-medium text-[var(--accent)]">
            {parsed.selected.length} selected
          </span>
        )}
      </div>
      <div className="flex flex-wrap gap-1.5">
        {PRESET_TUITION_NOTES.map((preset) => {
          const active = parsed.selected.includes(preset);
          return (
            <button
              key={preset}
              type="button"
              aria-pressed={active}
              onClick={() => togglePreset(preset)}
              className={`inline-flex items-center gap-1 rounded-xl border px-2.5 py-1.5 text-left text-xs font-medium transition-all cursor-pointer ${
                active
                  ? 'border-[var(--accent)] bg-[var(--accent-soft)] text-[var(--accent)]'
                  : 'border-[var(--line-soft)] bg-[var(--bg-subtle)] text-[var(--ink-secondary)] hover:border-[var(--accent)]/40 hover:text-[var(--ink-primary)]'
              }`}
            >
              {active && <Check className="h-3 w-3 shrink-0" />}
              <span>{preset}</span>
            </button>
          );
        })}
      </div>
      <input
        type="text"
        value={effectiveCustom}
        onChange={(e) => handleCustomChange(e.target.value)}
        placeholder="Optional short extra comment (optional)"
        maxLength={200}
        className="input-glass h-9 w-full rounded-xl px-3 text-xs text-[var(--ink-primary)]"
      />
    </div>
  );
};
