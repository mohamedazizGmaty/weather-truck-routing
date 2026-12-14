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
    <div className="rounded-xl border border-slate-200 bg-white/95 px-4 py-3 shadow-lg backdrop-blur-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={() => setIsPlaying((p) => !p)}
            className="inline-flex h-7 items-center gap-1 rounded-md bg-slate-900 px-2.5 text-xs font-semibold text-white transition hover:bg-slate-800"
          >
            {isPlaying ? "Pause" : "Play 48h"}
          </button>
          <div>
            <span className="text-xs font-bold text-slate-900">
              Corridor Forecast: +{hourOffset}h
            </span>
            {activeSlice && (
              <span className="ml-2 text-xs text-slate-500">
                ({formatTimestamp(activeSlice.timestamp)})
              </span>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => onChangeHour(Math.max(0, hourOffset - 1))}
            disabled={hourOffset === 0}
            className="rounded border border-slate-200 px-2 py-0.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            -1h
          </button>
          <button
            type="button"
            onClick={() => onChangeHour(Math.min(48, hourOffset + 1))}
            disabled={hourOffset === 48}
            className="rounded border border-slate-200 px-2 py-0.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40"
          >
            +1h
          </button>
          <label className="ml-2 inline-flex cursor-pointer items-center gap-1.5 text-xs font-medium text-slate-700">
            <input
              type="checkbox"
              checked={showHeatmap}
              onChange={onToggleHeatmap}
              className="h-3.5 w-3.5 rounded border-slate-300 text-blue-600 focus:ring-blue-500"
            />
            Heatmap
          </label>
        </div>
      </div>

      <div className="mt-2.5 flex items-center gap-3">
        <span className="text-[11px] font-semibold text-slate-500">0h</span>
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
          className="h-2 w-full cursor-pointer appearance-none rounded-lg bg-slate-200 accent-blue-600"
        />
        <span className="text-[11px] font-semibold text-slate-500">48h</span>
      </div>
    </div>
  );
};
