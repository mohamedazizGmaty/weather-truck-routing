import React, { useState } from "react";
import type { RouteAnalyzeRequest } from "../types/routing";

interface RouteFormProps {
  onSubmit: (request: RouteAnalyzeRequest) => void;
  isLoading: boolean;
}

const PRESET_CORRIDORS = [
  {
    label: "Chicago → Omaha",
    origin: "Chicago, IL",
    destination: "Omaha, NE",
    weight: 42000,
  },
  {
    label: "Denver → Salt Lake City",
    origin: "Denver, CO",
    destination: "Salt Lake City, UT",
    weight: 36000,
  },
  {
    label: "Dallas → Kansas City",
    origin: "Dallas, TX",
    destination: "Kansas City, MO",
    weight: 28000,
  },
];

function getDefaultLocalDatetime(): string {
  const now = new Date();
  now.setMinutes(0, 0, 0);
  now.setHours(now.getHours() + 1);
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(
    now.getDate()
  )}T${pad(now.getHours())}:${pad(now.getMinutes())}`;
}

export const RouteForm: React.FC<RouteFormProps> = ({ onSubmit, isLoading }) => {
  const [origin, setOrigin] = useState("Chicago, IL");
  const [destination, setDestination] = useState("Omaha, NE");
  const [departureLocal, setDepartureLocal] = useState(getDefaultLocalDatetime);
  const [loadWeight, setLoadWeight] = useState("38000");
  const [intervalMiles, setIntervalMiles] = useState<10 | 25 | 50>(25);
  const [formError, setFormError] = useState<string | null>(null);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    if (!origin.trim() || !destination.trim()) {
      setFormError("Please enter both an origin and a destination.");
      return;
    }

    const parsedWeight = Number(loadWeight);
    if (!Number.isFinite(parsedWeight) || parsedWeight < 0) {
      setFormError("Load weight must be a non-negative number in pounds.");
      return;
    }

    const parsedDate = new Date(departureLocal);
    if (Number.isNaN(parsedDate.getTime())) {
      setFormError("Please select a valid departure date and time.");
      return;
    }

    onSubmit({
      origin: origin.trim(),
      destination: destination.trim(),
      departure_time: parsedDate.toISOString(),
      load_weight_lbs: parsedWeight,
      checkpoint_interval_miles: intervalMiles,
    });
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <div className="flex flex-wrap gap-1.5">
        {PRESET_CORRIDORS.map((preset) => (
          <button
            key={preset.label}
            type="button"
            onClick={() => {
              setOrigin(preset.origin);
              setDestination(preset.destination);
              setLoadWeight(String(preset.weight));
            }}
            className="rounded-md border border-slate-200 bg-slate-50 px-2 py-1 text-xs font-medium text-slate-600 transition hover:border-slate-300 hover:bg-slate-100"
          >
            {preset.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-3">
        <div>
          <label
            htmlFor="origin-input"
            className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600"
          >
            Origin
          </label>
          <input
            id="origin-input"
            type="text"
            value={origin}
            onChange={(e) => setOrigin(e.target.value)}
            placeholder="e.g. Chicago, IL or 41.88, -87.63"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="destination-input"
            className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600"
          >
            Destination
          </label>
          <input
            id="destination-input"
            type="text"
            value={destination}
            onChange={(e) => setDestination(e.target.value)}
            placeholder="e.g. Omaha, NE or 41.26, -95.93"
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="departure-input"
            className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600"
          >
            Departure Date &amp; Time
          </label>
          <input
            id="departure-input"
            type="datetime-local"
            value={departureLocal}
            onChange={(e) => setDepartureLocal(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
          />
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between">
            <label
              htmlFor="weight-input"
              className="text-xs font-semibold uppercase tracking-wide text-slate-600"
            >
              Load Weight (lb)
            </label>
            <span className="text-[11px] text-slate-500">
              Rules trigger &gt;30k &amp; &gt;40k lb
            </span>
          </div>
          <input
            id="weight-input"
            type="number"
            min={0}
            max={200000}
            step={500}
            value={loadWeight}
            onChange={(e) => setLoadWeight(e.target.value)}
            className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-slate-900 shadow-xs focus:border-blue-500 focus:ring-2 focus:ring-blue-500/20 focus:outline-none"
          />
          <div className="mt-1.5 flex gap-1.5">
            {[22000, 35000, 45000].map((w) => (
              <button
                key={w}
                type="button"
                onClick={() => setLoadWeight(String(w))}
                className={`rounded px-2 py-0.5 text-[11px] font-medium transition ${
                  Number(loadWeight) === w
                    ? "bg-slate-800 text-white"
                    : "bg-slate-100 text-slate-600 hover:bg-slate-200"
                }`}
              >
                {(w / 1000).toFixed(0)}k lb
              </button>
            ))}
          </div>
        </div>

        <div>
          <span className="mb-1 block text-xs font-semibold uppercase tracking-wide text-slate-600">
            Checkpoint Interval
          </span>
          <div className="grid grid-cols-3 gap-2">
            {([10, 25, 50] as const).map((val) => (
              <button
                key={val}
                type="button"
                onClick={() => setIntervalMiles(val)}
                className={`rounded-lg border py-2 text-xs font-semibold transition ${
                  intervalMiles === val
                    ? "border-blue-600 bg-blue-600 text-white shadow-xs"
                    : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
                }`}
              >
                {val} mi
              </button>
            ))}
          </div>
        </div>
      </div>

      {formError && (
        <p className="rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-medium text-red-700">
          {formError}
        </p>
      )}

      <button
        type="submit"
        disabled={isLoading}
        className="flex w-full items-center justify-center gap-2 rounded-lg bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:bg-slate-800 disabled:cursor-not-allowed disabled:opacity-60"
      >
        {isLoading ? (
          <>
            <span className="h-4 w-4 animate-spin rounded-full border-2 border-white/30 border-t-white" />
            Analyzing 3 Routes &amp; Weather...
          </>
        ) : (
          "Analyze Routes & Weather Risk"
        )}
      </button>
    </form>
  );
};
