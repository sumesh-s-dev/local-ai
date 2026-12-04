import React from 'react';

export function SettingRow({ label, checked, onChange }) {
  return (
    <label className="mb-1.5 flex cursor-pointer items-start gap-2 text-[11px] leading-snug text-[var(--vscode-foreground)]">
      <input
        type="checkbox"
        className="mt-0.5 shrink-0"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>{label}</span>
    </label>
  );
}
