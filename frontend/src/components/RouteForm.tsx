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

  const inputStyle: React.CSSProperties = {
    backgroundColor: "var(--bg-nested)",
    borderColor: "var(--border-subtle)",
    color: "var(--text-primary)",
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-3.5">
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
            className="rounded-md border px-2 py-1 text-[11px] font-medium transition hover:opacity-90"
            style={{
              backgroundColor: "var(--bg-nested)",
              borderColor: "var(--border-subtle)",
              color: "var(--text-secondary)",
            }}
          >
            {preset.label}
          </button>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-3">
        <div>
          <label
            htmlFor="origin-input"
            className="mb-1 block text-[11px] font-semibold uppercase tracking-wider"
            style={{ color: "var(--text-secondary)" }}
          >
            Origin
          </label>
          <input
            id="origin-input"
            type="text"
            value={origin}
            onChange={(e) => setOrigin(e.target.value)}
            placeholder="e.g. Chicago, IL or 41.88, -87.63"
            style={inputStyle}
            className="w-full rounded-lg border px-3 py-2 text-sm focus:border-[var(--brand-teal)] focus:ring-2 focus:ring-[var(--brand-teal-soft)] focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="destination-input"
            className="mb-1 block text-[11px] font-semibold uppercase tracking-wider"
            style={{ color: "var(--text-secondary)" }}
          >
            Destination
          </label>
          <input
            id="destination-input"
            type="text"
            value={destination}
            onChange={(e) => setDestination(e.target.value)}
            placeholder="e.g. Omaha, NE or 41.26, -95.93"
            style={inputStyle}
            className="w-full rounded-lg border px-3 py-2 text-sm focus:border-[var(--brand-teal)] focus:ring-2 focus:ring-[var(--brand-teal-soft)] focus:outline-none"
          />
        </div>

        <div>
          <label
            htmlFor="departure-input"
            className="mb-1 block text-[11px] font-semibold uppercase tracking-wider"
            style={{ color: "var(--text-secondary)" }}
          >
            Departure Date &amp; Time
          </label>
          <input
            id="departure-input"
            type="datetime-local"
            value={departureLocal}
            onChange={(e) => setDepartureLocal(e.target.value)}
            style={inputStyle}
            className="w-full rounded-lg border px-3 py-2 text-sm focus:border-[var(--brand-teal)] focus:ring-2 focus:ring-[var(--brand-teal-soft)] focus:outline-none"
          />
        </div>

        <div>
          <div className="mb-1 flex items-center justify-between">
            <label
              htmlFor="weight-input"
              className="text-[11px] font-semibold uppercase tracking-wider"
              style={{ color: "var(--text-secondary)" }}
            >
              Load Weight (lb)
            </label>
            <span
              className="text-[11px]"
              style={{ color: "var(--text-muted)" }}
            >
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
            style={inputStyle}
            className="w-full rounded-lg border px-3 py-2 text-sm focus:border-[var(--brand-teal)] focus:ring-2 focus:ring-[var(--brand-teal-soft)] focus:outline-none"
          />
          <div className="mt-1.5 flex gap-1.5">
            {[22000, 35000, 45000].map((w) => {
              const active = Number(loadWeight) === w;
              return (
                <button
                  key={w}
                  type="button"
                  onClick={() => setLoadWeight(String(w))}
                  className="rounded-md border px-2.5 py-0.5 text-[11px] font-semibold transition"
                  style={
                    active
                      ? {
                          backgroundColor: "var(--brand-teal)",
                          borderColor: "var(--brand-teal)",
                          color: "#ffffff",
                        }
                      : {
                          backgroundColor: "var(--bg-nested)",
                          borderColor: "var(--border-subtle)",
                          color: "var(--text-secondary)",
                        }
                  }
                >
                  {(w / 1000).toFixed(0)}k lb
                </button>
              );
            })}
          </div>
        </div>

        <div>
          <span
            className="mb-1 block text-[11px] font-semibold uppercase tracking-wider"
            style={{ color: "var(--text-secondary)" }}
          >
            Checkpoint Interval
          </span>
          <div className="grid grid-cols-3 gap-2">
            {([10, 25, 50] as const).map((val) => {
              const active = intervalMiles === val;
              return (
                <button
                  key={val}
                  type="button"
                  onClick={() => setIntervalMiles(val)}
                  className="rounded-lg border py-2 text-xs font-semibold transition"
                  style={
                    active
                      ? {
                          backgroundColor: "var(--brand-teal)",
                          borderColor: "var(--brand-teal)",
                          color: "#ffffff",
                        }
                      : {
                          backgroundColor: "var(--bg-nested)",
                          borderColor: "var(--border-subtle)",
                          color: "var(--text-secondary)",
                        }
                  }
                >
                  {val} mi
                </button>
              );
            })}
          </div>
        </div>
      </div>

      {formError && (
        <p
          className="rounded-lg border px-3 py-2 text-xs font-medium"
          style={{
            backgroundColor: "var(--brand-coral-soft)",
            borderColor: "var(--brand-coral)",
            color: "var(--brand-coral)",
          }}
        >
          {formError}
        </p>
      )}

      <button
        type="submit"
        disabled={isLoading}
        className="flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold text-white shadow-sm transition hover:opacity-95 disabled:cursor-not-allowed disabled:opacity-60"
        style={{
          backgroundColor: "var(--brand-coral)",
        }}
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
