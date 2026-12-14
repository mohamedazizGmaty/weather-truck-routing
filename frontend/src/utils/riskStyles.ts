import type { RiskLevel } from "../types/routing";

export const RISK_COLORS: Record<RiskLevel, string> = {
  Low: "#00948E", // Spotter Teal
  Moderate: "#F59E0B", // Amber
  High: "#F97316", // Warm Orange
  Severe: "#FF5468", // Spotter Coral
  "No Travel": "#D91B5C", // Deep Crimson/Magenta Alert
};

export const RISK_BADGE_CLASSES: Record<RiskLevel, string> = {
  Low: "bg-[#007B76]/15 text-[#007B76] dark:text-[#6EE7DF] border-[#007B76]/35",
  Moderate:
    "bg-amber-500/15 text-amber-800 dark:text-amber-300 border-amber-500/35",
  High: "bg-orange-500/15 text-orange-800 dark:text-orange-300 border-orange-500/35",
  Severe:
    "bg-[#FF5468]/15 text-[#D12C43] dark:text-[#FF8594] border-[#FF5468]/40",
  "No Travel":
    "bg-[#D91B5C]/15 text-[#B0124A] dark:text-[#FB7185] border-[#D91B5C]/45",
};

export function formatDuration(minutes: number): string {
  const rounded = Math.round(minutes);
  const hrs = Math.floor(rounded / 60);
  const mins = rounded % 60;
  if (hrs === 0) return `${mins}m`;
  return `${hrs}h ${mins}m`;
}

export function formatTimestamp(isoString: string): string {
  const date = new Date(isoString);
  if (Number.isNaN(date.getTime())) return isoString;
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}
