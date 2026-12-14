import type { RiskLevel } from "../types/routing";

export const RISK_COLORS: Record<RiskLevel, string> = {
  Low: "#10b981",
  Moderate: "#f59e0b",
  High: "#f97316",
  Severe: "#ef4444",
  "No Travel": "#9333ea",
};

export const RISK_BADGE_CLASSES: Record<RiskLevel, string> = {
  Low: "bg-emerald-500/15 text-emerald-700 border-emerald-500/30",
  Moderate: "bg-amber-500/15 text-amber-800 border-amber-500/30",
  High: "bg-orange-500/15 text-orange-800 border-orange-500/30",
  Severe: "bg-red-500/15 text-red-700 border-red-500/30",
  "No Travel": "bg-purple-600/15 text-purple-800 border-purple-600/30",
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
