import React, { useEffect, useState } from "react";

interface RulesInfoModalProps {
  isOpen: boolean;
  onClose: () => void;
}

const STEPS = [
  {
    number: 1,
    title: "3 Routes, Checkpoints & ETA",
    subtitle: "How we build and time-align each corridor",
  },
  {
    number: 2,
    title: "Weather Rules & Load Overrides",
    subtitle: "How wind, rain, snow, and truck weight combine",
  },
  {
    number: 3,
    title: "Safety-First Route Ranking",
    subtitle: "How the recommended route is selected",
  },
] as const;

export const RulesInfoModal: React.FC<RulesInfoModalProps> = ({
  isOpen,
  onClose,
}) => {
  const [step, setStep] = useState(0);

  useEffect(() => {
    if (!isOpen) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
      if (e.key === "ArrowRight") setStep((s) => Math.min(2, s + 1));
      if (e.key === "ArrowLeft") setStep((s) => Math.max(0, s - 1));
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="rules-modal-title"
      className="animate-modal-backdrop fixed inset-0 z-[1000] flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-md"
      onClick={onClose}
    >
      <div
        className="animate-modal-card relative w-full max-w-xl overflow-hidden rounded-2xl border"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-strong)",
          boxShadow: "var(--shadow-float)",
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div
          className="flex items-start justify-between gap-3 border-b px-5 py-4"
          style={{ borderColor: "var(--border-subtle)" }}
        >
          <div>
            <div className="flex items-center gap-2">
              <span
                className="rounded-full px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-white"
                style={{ backgroundColor: "var(--brand-teal)" }}
              >
                Routing &amp; Risk Engine
              </span>
              <span
                className="text-xs font-medium"
                style={{ color: "var(--text-muted)" }}
              >
                Step {step + 1} of {STEPS.length}
              </span>
            </div>
            <h2
              id="rules-modal-title"
              className="mt-1 text-base font-bold"
              style={{ color: "var(--text-primary)" }}
            >
              {STEPS[step].title}
            </h2>
            <p className="text-xs" style={{ color: "var(--text-secondary)" }}>
              {STEPS[step].subtitle}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="Close rules guide"
            className="flex h-8 w-8 items-center justify-center rounded-lg border text-sm font-bold transition hover:opacity-80"
            style={{
              backgroundColor: "var(--bg-nested)",
              borderColor: "var(--border-subtle)",
              color: "var(--text-primary)",
            }}
          >
            ✕
          </button>
        </div>

        {/* Stepper Pills */}
        <div
          className="grid grid-cols-3 gap-2 border-b px-5 py-2.5"
          style={{
            backgroundColor: "var(--bg-nested)",
            borderColor: "var(--border-subtle)",
          }}
        >
          {STEPS.map((item, idx) => {
            const active = idx === step;
            const completed = idx < step;
            return (
              <button
                key={item.number}
                type="button"
                onClick={() => setStep(idx)}
                className="flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left text-[11px] font-semibold transition"
                style={
                  active
                    ? {
                        backgroundColor: "var(--bg-surface)",
                        borderColor: "var(--brand-teal)",
                        color: "var(--text-primary)",
                      }
                    : {
                        backgroundColor: "transparent",
                        borderColor: "transparent",
                        color: completed
                          ? "var(--brand-teal)"
                          : "var(--text-muted)",
                      }
                }
              >
                <span
                  className="inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold text-white"
                  style={{
                    backgroundColor: active
                      ? "var(--brand-coral)"
                      : completed
                        ? "var(--brand-teal)"
                        : "var(--text-muted)",
                  }}
                >
                  {item.number}
                </span>
                <span className="truncate">{item.title}</span>
              </button>
            );
          })}
        </div>

        {/* Step Content */}
        <div
          key={step}
          className="animate-step-in space-y-3 px-5 py-4 text-xs leading-relaxed"
          style={{ color: "var(--text-primary)" }}
        >
          {step === 0 && (
            <>
              <div
                className="rounded-xl border p-3"
                style={{
                  backgroundColor: "var(--bg-nested)",
                  borderColor: "var(--border-subtle)",
                }}
              >
                <div className="font-bold">1. Always 3 Distinct Corridors</div>
                <p
                  className="mt-1"
                  style={{ color: "var(--text-secondary)" }}
                >
                  We fetch up to 3 driving routes between your Origin and
                  Destination. If the map provider returns fewer than 3, we
                  automatically synthesize clean road detours so 3 options are
                  always compared.
                </p>
              </div>

              <div
                className="rounded-xl border p-3"
                style={{
                  backgroundColor: "var(--bg-nested)",
                  borderColor: "var(--border-subtle)",
                }}
              >
                <div className="font-bold">
                  2. Mile-Interval Checkpoints (10 / 25 / 50 mi)
                </div>
                <p
                  className="mt-1"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Each route is sampled every <b>10, 25, or 50 miles</b> along
                  its geometry. We calculate each checkpoint&apos;s exact{" "}
                  <b>ETA</b> (Departure Time + cumulative travel time).
                </p>
              </div>

              <div
                className="rounded-xl border p-3"
                style={{
                  backgroundColor: "var(--bg-nested)",
                  borderColor: "var(--border-subtle)",
                }}
              >
                <div className="font-bold">
                  3. ETA-Matched Hourly Weather (Normalized Units)
                </div>
                <p
                  className="mt-1"
                  style={{ color: "var(--text-secondary)" }}
                >
                  We query the hourly forecast matching each checkpoint&apos;s
                  ETA and normalize all metrics to <b>Wind (mph)</b>,{" "}
                  <b>Rain (in/hr)</b>, and <b>Snow (in/hr)</b>.
                </p>
              </div>
            </>
          )}

          {step === 1 && (
            <>
              <div className="overflow-hidden rounded-xl border" style={{ borderColor: "var(--border-subtle)" }}>
                <table className="w-full text-left text-[11px]">
                  <thead style={{ backgroundColor: "var(--bg-nested)" }}>
                    <tr>
                      <th className="px-2.5 py-2 font-bold">Severity (Weight)</th>
                      <th className="px-2.5 py-2 font-bold">Wind (mph)</th>
                      <th className="px-2.5 py-2 font-bold">Rain (in/hr)</th>
                      <th className="px-2.5 py-2 font-bold">Snow (in/hr)</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[
                      ["Low (1)", "< 25", "< 0.10", "< 0.5", "#00948E"],
                      ["Moderate (2)", "25–34", "0.10–0.25", "0.5–1.0", "#F59E0B"],
                      ["High (3)", "35–44", "0.25–0.50", "1.0–2.0", "#F97316"],
                      ["Severe (4)", "45–54", "0.50–1.00", "2.0–3.0", "#FF5468"],
                      ["No Travel (5)", "≥ 55", "> 1.00", "> 3.0", "#D91B5C"],
                    ].map(([lvl, w, r, s, color]) => (
                      <tr
                        key={lvl}
                        className="border-t"
                        style={{ borderColor: "var(--border-subtle)" }}
                      >
                        <td className="px-2.5 py-1.5 font-bold" style={{ color }}>
                          {lvl}
                        </td>
                        <td className="px-2.5 py-1.5">{w}</td>
                        <td className="px-2.5 py-1.5">{r}</td>
                        <td className="px-2.5 py-1.5">{s}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div
                className="rounded-xl border p-3"
                style={{
                  backgroundColor: "var(--brand-coral-soft)",
                  borderColor: "var(--brand-coral)",
                }}
              >
                <div
                  className="font-bold"
                  style={{ color: "var(--brand-coral)" }}
                >
                  Truck Load-Weight Wind Overrides
                </div>
                <ul className="mt-1.5 list-disc space-y-1 pl-4">
                  <li>
                    <b>Wind ≥ 55 mph:</b> Always <b>No Travel</b> (any load).
                  </li>
                  <li>
                    <b>45–54 mph + Load &gt; 30,000 lb:</b> Upgraded to{" "}
                    <b>No Travel</b>.
                  </li>
                  <li>
                    <b>35–44 mph + Load &gt; 40,000 lb:</b> Upgraded to{" "}
                    <b>Severe</b>.
                  </li>
                </ul>
                <p
                  className="mt-1.5 text-[11px]"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Each checkpoint takes the <b>highest severity</b> among wind,
                  rain, and snow and records what triggered it.
                </p>
              </div>
            </>
          )}

          {step === 2 && (
            <>
              <div
                className="rounded-xl border p-3"
                style={{
                  backgroundColor: "var(--bg-nested)",
                  borderColor: "var(--border-subtle)",
                }}
              >
                <div className="font-bold">
                  Route Recommendation Precedence Order
                </div>
                <p
                  className="mt-1"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Checkpoint risks are attributed to their corridor miles, then
                  all 3 routes are ranked strictly in this order:
                </p>
                <ol className="mt-2 list-decimal space-y-1 pl-4 font-medium">
                  <li>
                    Fewest <b>No Travel</b> miles{" "}
                    <span style={{ color: "var(--text-muted)" }}>
                      (never recommends No Travel over Severe)
                    </span>
                  </li>
                  <li>
                    Fewest <b>Severe</b> miles
                  </li>
                  <li>
                    Fewest <b>High</b> miles
                  </li>
                  <li>
                    Lowest distance-weighted <b>Average Risk Score</b>
                  </li>
                  <li>
                    Shortest <b>Travel Time</b>
                  </li>
                </ol>
              </div>

              <div
                className="rounded-xl border p-3"
                style={{
                  backgroundColor: "var(--brand-teal-soft)",
                  borderColor: "var(--brand-teal)",
                }}
              >
                <div
                  className="font-bold"
                  style={{ color: "var(--brand-teal)" }}
                >
                  Smooth 0–48h Forecast Heatmap
                </div>
                <p
                  className="mt-1"
                  style={{ color: "var(--text-secondary)" }}
                >
                  All 49 hourly slices (<code>0h–48h</code>) are pre-indexed in
                  memory on the initial analysis, so scrubbing the slider
                  updates the canvas heatmap at 60fps with{" "}
                  <b>zero extra API calls</b>.
                </p>
              </div>
            </>
          )}
        </div>

        {/* Modal Footer */}
        <div
          className="flex items-center justify-between border-t px-5 py-3"
          style={{
            backgroundColor: "var(--bg-nested)",
            borderColor: "var(--border-subtle)",
          }}
        >
          <button
            type="button"
            onClick={() => setStep((s) => Math.max(0, s - 1))}
            disabled={step === 0}
            className="rounded-lg border px-3 py-1.5 text-xs font-semibold transition disabled:opacity-40"
            style={{
              backgroundColor: "var(--bg-surface)",
              borderColor: "var(--border-subtle)",
              color: "var(--text-primary)",
            }}
          >
            ← Previous
          </button>

          <div className="flex items-center gap-1.5">
            {STEPS.map((item, idx) => (
              <span
                key={item.number}
                className="h-2 rounded-full transition-all"
                style={{
                  width: idx === step ? "20px" : "8px",
                  backgroundColor:
                    idx === step ? "var(--brand-coral)" : "var(--border-strong)",
                }}
              />
            ))}
          </div>

          {step < STEPS.length - 1 ? (
            <button
              type="button"
              onClick={() => setStep((s) => Math.min(2, s + 1))}
              className="rounded-lg px-3.5 py-1.5 text-xs font-semibold text-white transition hover:opacity-95"
              style={{ backgroundColor: "var(--brand-teal)" }}
            >
              Next →
            </button>
          ) : (
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg px-3.5 py-1.5 text-xs font-semibold text-white transition hover:opacity-95"
              style={{ backgroundColor: "var(--brand-coral)" }}
            >
              Got It
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
