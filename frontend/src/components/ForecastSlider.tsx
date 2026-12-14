import React, { useEffect, useState } from "react";
import type { HeatmapSlice } from "../types/routing";
import { formatTimestamp } from "../utils/riskStyles";

interface ForecastSliderProps {
  slices: HeatmapSlice[];
  hourOffset: number;
  onChangeHour: React.Dispatch<React.SetStateAction<number>>;
  showHeatmap: boolean;
  onToggleHeatmap: () => void;
}

export const ForecastSlider: React.FC<ForecastSliderProps> = ({
  slices,
  hourOffset,
  onChangeHour,
  showHeatmap,
  onToggleHeatmap,
}) => {
  const [isPlaying, setIsPlaying] = useState(false);

  useEffect(() => {
    if (!isPlaying) return;
    const timer = window.setInterval(() => {
      onChangeHour((prev) => (prev + 1) % 49);
    }, 350);
    return () => window.clearInterval(timer);
  }, [isPlaying, onChangeHour]);

  const activeSlice = slices[hourOffset] || slices[0];

  return (
    <div
      className="rounded-xl border px-4 py-3 backdrop-blur-md"
      style={{
        backgroundColor: "var(--bg-surface)",
        borderColor: "var(--border-strong)",
        boxShadow: "var(--shadow-float)",
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setIsPlaying((p) => !p)}
            className="inline-flex h-7 items-center gap-1.5 rounded-md px-3 text-xs font-semibold text-white transition hover:opacity-95"
            style={{
              backgroundColor: isPlaying
                ? "var(--brand-coral)"
                : "var(--brand-teal)",
            }}
          >
            {isPlaying ? "Pause" : "Play 48h"}
          </button>
          <div>
            <span
              className="text-xs font-bold"
              style={{ color: "var(--text-primary)" }}
            >
              Corridor Forecast: +{hourOffset}h
            </span>
            {activeSlice && (
              <span
                className="ml-2 text-xs"
                style={{ color: "var(--text-secondary)" }}
              >
                ({formatTimestamp(activeSlice.timestamp)})
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              onChangeHour((h) => Math.max(0, h - 1));
            }}
            disabled={hourOffset === 0}
            className="rounded border px-2 py-0.5 text-xs font-semibold transition disabled:opacity-40"
            style={{
              backgroundColor: "var(--bg-nested)",
              borderColor: "var(--border-subtle)",
              color: "var(--text-primary)",
            }}
          >
            -1h
          </button>
          <button
            type="button"
            onClick={() => {
              setIsPlaying(false);
              onChangeHour((h) => Math.min(48, h + 1));
            }}
            disabled={hourOffset === 48}
            className="rounded border px-2 py-0.5 text-xs font-semibold transition disabled:opacity-40"
            style={{
              backgroundColor: "var(--bg-nested)",
              borderColor: "var(--border-subtle)",
              color: "var(--text-primary)",
            }}
          >
            +1h
          </button>
          <label
            className="ml-2 inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium"
            style={{ color: "var(--text-primary)" }}
          >
            <input
              type="checkbox"
              checked={showHeatmap}
              onChange={onToggleHeatmap}
              className="h-3.5 w-3.5 rounded accent-[var(--brand-teal)]"
            />
            Heatmap
          </label>
        </div>
      </div>

      <div className="mt-2.5 flex items-center gap-3">
        <span
          className="text-[11px] font-semibold"
          style={{ color: "var(--text-muted)" }}
        >
          0h
        </span>
        <input
          type="range"
          min={0}
          max={48}
          step={1}
          value={hourOffset}
          onChange={(e) => {
            setIsPlaying(false);
            onChangeHour(Number(e.target.value));
          }}
          aria-label="0 to 48 hour forecast offset"
          className="spotter-slider w-full cursor-pointer"
        />
        <span
          className="text-[11px] font-semibold"
          style={{ color: "var(--text-muted)" }}
        >
          48h
        </span>
      </div>
    </div>
  );
};
