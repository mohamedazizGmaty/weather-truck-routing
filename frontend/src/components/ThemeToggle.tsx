import React from "react";
import type { ThemePreference } from "../hooks/useTheme";

interface ThemeToggleProps {
  preference: ThemePreference;
  onChange: (next: ThemePreference) => void;
}

const OPTIONS: { value: ThemePreference; label: string }[] = [
  { value: "light", label: "Light" },
  { value: "dark", label: "Dark" },
  { value: "system", label: "System" },
];

export const ThemeToggle: React.FC<ThemeToggleProps> = ({
  preference,
  onChange,
}) => {
  return (
    <div
      role="group"
      aria-label="Color theme"
      className="inline-flex items-center rounded-lg border p-0.5 text-xs"
      style={{
        backgroundColor: "var(--bg-nested)",
        borderColor: "var(--border-subtle)",
      }}
    >
      {OPTIONS.map((opt) => {
        const active = preference === opt.value;
        return (
          <button
            key={opt.value}
            type="button"
            onClick={() => onChange(opt.value)}
            aria-pressed={active}
            className="rounded-md px-2.5 py-1 font-semibold transition"
            style={
              active
                ? {
                    backgroundColor: "var(--bg-surface)",
                    color: "var(--text-primary)",
                    boxShadow: "var(--shadow-card)",
                  }
                : {
                    color: "var(--text-secondary)",
                  }
            }
          >
            {opt.label}
          </button>
        );
      })}
    </div>
  );
};
