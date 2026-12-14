import { useRef, useState } from "react";
import { analyzeRoutes } from "./api/routingApi";
import { ForecastSlider } from "./components/ForecastSlider";
import { RecommendationPanel } from "./components/RecommendationPanel";
import { RouteForm } from "./components/RouteForm";
import { RouteMap } from "./components/RouteMap";
import { RulesInfoModal } from "./components/RulesInfoModal";
import { SpotterLogo } from "./components/SpotterLogo";
import { ThemeToggle } from "./components/ThemeToggle";
import { useTheme } from "./hooks/useTheme";
import type {
  RouteAnalysisResponse,
  RouteAnalyzeRequest,
} from "./types/routing";

export function App() {
  const { preference, resolvedTheme, setPreference } = useTheme();
  const [analysis, setAnalysis] = useState<RouteAnalysisResponse | null>(null);
  const [selectedRouteId, setSelectedRouteId] = useState<string>("");
  const [hourOffset, setHourOffset] = useState<number>(0);
  const [showHeatmap, setShowHeatmap] = useState<boolean>(true);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [railCollapsed, setRailCollapsed] = useState<boolean>(false);
  const [rulesModalOpen, setRulesModalOpen] = useState<boolean>(false);
  const abortRef = useRef<AbortController | null>(null);

  const handleAnalyze = async (request: RouteAnalyzeRequest) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;

    setIsLoading(true);
    setError(null);

    try {
      const result = await analyzeRoutes(request, controller.signal);
      setAnalysis(result);
      setSelectedRouteId(result.recommended_route_id);
      setHourOffset(0);
    } catch (err) {
      if ((err as Error).name === "AbortError") return;
      setError(
        err instanceof Error
          ? err.message
          : "Failed to analyze routes. Please try again."
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div
      className="flex min-h-screen flex-col lg:h-screen lg:overflow-hidden"
      style={{
        backgroundColor: "var(--bg-canvas)",
        color: "var(--text-primary)",
      }}
    >
      {/* Top Command Bar */}
      <header
        className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b px-4 py-2.5 sm:px-5"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-subtle)",
          boxShadow: "var(--shadow-card)",
        }}
      >
        <SpotterLogo />

        <div className="flex items-center gap-3">
          {analysis ? (
            <div
              className="hidden items-center gap-2 rounded-lg border px-3 py-1 text-xs md:flex"
              style={{
                backgroundColor: "var(--bg-nested)",
                borderColor: "var(--border-subtle)",
              }}
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: "var(--brand-teal)" }}
              />
              <span className="font-semibold">
                {analysis.origin.label} → {analysis.destination.label}
              </span>
              <span style={{ color: "var(--text-secondary)" }}>
                · {analysis.checkpoint_interval_miles} mi ·{" "}
                {analysis.load_weight_lbs.toLocaleString()} lb
              </span>
            </div>
          ) : (
            <div
              className="hidden items-center gap-2 rounded-lg border px-3 py-1 text-xs md:flex"
              style={{
                backgroundColor: "var(--bg-nested)",
                borderColor: "var(--border-subtle)",
                color: "var(--text-secondary)",
              }}
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{ backgroundColor: "var(--brand-mint)" }}
              />
              Ready for Corridor Analysis
            </div>
          )}

          <button
            type="button"
            onClick={() => setRailCollapsed((v) => !v)}
            className="hidden rounded-lg border px-2.5 py-1.5 text-xs font-semibold transition lg:inline-flex"
            style={{
              backgroundColor: "var(--bg-nested)",
              borderColor: "var(--border-subtle)",
              color: "var(--text-primary)",
            }}
          >
            {railCollapsed ? "Show Controls" : "Expand Map"}
          </button>

          <ThemeToggle preference={preference} onChange={setPreference} />
        </div>
      </header>

      {/* Main Workspace */}
      <main className="flex flex-1 flex-col gap-4 p-4 lg:flex-row lg:overflow-hidden">
        {/* Left Dispatch & Route Control Rail */}
        {!railCollapsed && (
          <aside className="flex w-full shrink-0 flex-col gap-4 lg:w-[410px] lg:overflow-y-auto lg:pr-1">
            <section
              className="rounded-2xl border p-4"
              style={{
                backgroundColor: "var(--bg-surface)",
                borderColor: "var(--border-subtle)",
                boxShadow: "var(--shadow-card)",
              }}
            >
              <div className="mb-3 flex items-center justify-between gap-2">
                <h2
                  className="text-[11px] font-bold uppercase tracking-wider"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Trip Parameters
                </h2>
                <button
                  type="button"
                  onClick={() => setRulesModalOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-semibold transition hover:opacity-90"
                  style={{
                    backgroundColor: "var(--brand-teal-soft)",
                    borderColor: "var(--brand-teal)",
                    color: "var(--brand-teal)",
                  }}
                >
                  <span
                    className="inline-flex h-3.5 w-3.5 items-center justify-center rounded-full text-[9px] font-bold text-white"
                    style={{ backgroundColor: "var(--brand-teal)" }}
                  >
                    i
                  </span>
                  How Rules Work
                </button>
              </div>
              <RouteForm onSubmit={handleAnalyze} isLoading={isLoading} />
            </section>

            {error && (
              <div
                className="rounded-xl border p-3.5 text-xs font-medium"
                style={{
                  backgroundColor: "var(--brand-coral-soft)",
                  borderColor: "var(--brand-coral)",
                  color: "var(--text-primary)",
                }}
              >
                <div
                  className="font-bold"
                  style={{ color: "var(--brand-coral)" }}
                >
                  Analysis Error
                </div>
                <div className="mt-1">{error}</div>
              </div>
            )}

            {analysis?.weather_notice && (
              <div
                className="rounded-xl border px-3.5 py-2.5 text-xs font-medium"
                style={{
                  backgroundColor: "rgba(245, 158, 11, 0.14)",
                  borderColor: "rgba(245, 158, 11, 0.45)",
                  color: "var(--text-primary)",
                }}
              >
                {analysis.weather_notice}
              </div>
            )}

            {analysis && (
              <section
                className="rounded-2xl border p-4"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--border-subtle)",
                  boxShadow: "var(--shadow-card)",
                }}
              >
                <RecommendationPanel
                  analysis={analysis}
                  selectedRouteId={selectedRouteId}
                  onSelectRoute={setSelectedRouteId}
                />
              </section>
            )}
          </aside>
        )}

        {/* Right Area: Interactive Map + 0-48h Slider */}
        <section className="relative flex min-h-[480px] flex-1 flex-col lg:min-h-0">
          <RouteMap
            analysis={analysis}
            selectedRouteId={selectedRouteId}
            onSelectRoute={setSelectedRouteId}
            hourOffset={hourOffset}
            showHeatmap={showHeatmap}
            theme={resolvedTheme}
          />

          {analysis && analysis.heatmap_slices.length > 0 && (
            <div className="pointer-events-auto absolute right-4 bottom-4 left-4 z-[400] mx-auto max-w-2xl">
              <ForecastSlider
                slices={analysis.heatmap_slices}
                hourOffset={hourOffset}
                onChangeHour={setHourOffset}
                showHeatmap={showHeatmap}
                onToggleHeatmap={() => setShowHeatmap((v) => !v)}
              />
            </div>
          )}

          {!analysis && !isLoading && (
            <div className="pointer-events-none absolute inset-0 z-[350] flex items-center justify-center p-6">
              <div
                className="max-w-md rounded-2xl border p-5 text-center backdrop-blur-md"
                style={{
                  backgroundColor: "var(--bg-surface)",
                  borderColor: "var(--border-strong)",
                  boxShadow: "var(--shadow-float)",
                }}
              >
                <div
                  className="mx-auto mb-2 inline-flex rounded-full px-3 py-1 text-[11px] font-bold uppercase tracking-wider"
                  style={{
                    backgroundColor: "var(--brand-teal-soft)",
                    color: "var(--brand-teal)",
                  }}
                >
                  Spotter Dispatch Ready
                </div>
                <h2
                  className="text-sm font-bold"
                  style={{ color: "var(--text-primary)" }}
                >
                  Evaluate 3 Corridors Against Hourly Weather
                </h2>
                <p
                  className="mt-1.5 text-xs leading-relaxed"
                  style={{ color: "var(--text-secondary)" }}
                >
                  Enter an origin, destination, departure time, load weight, and
                  checkpoint interval to compare 3 routes with load-weight wind
                  overrides and a 0–48 hour corridor heatmap.
                </p>
              </div>
            </div>
          )}
        </section>
      </main>

      <RulesInfoModal
        isOpen={rulesModalOpen}
        onClose={() => setRulesModalOpen(false)}
      />
    </div>
  );
}

export default App;
