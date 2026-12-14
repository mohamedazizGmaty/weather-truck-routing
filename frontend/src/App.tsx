import { useRef, useState } from "react";
import { analyzeRoutes } from "./api/routingApi";
import { ForecastSlider } from "./components/ForecastSlider";
import { RecommendationPanel } from "./components/RecommendationPanel";
import { RouteForm } from "./components/RouteForm";
import { RouteMap } from "./components/RouteMap";
import type {
  RouteAnalysisResponse,
  RouteAnalyzeRequest,
} from "./types/routing";

export function App() {
  const [analysis, setAnalysis] = useState<RouteAnalysisResponse | null>(null);
  const [selectedRouteId, setSelectedRouteId] = useState<string>("");
  const [hourOffset, setHourOffset] = useState<number>(0);
  const [showHeatmap, setShowHeatmap] = useState<boolean>(true);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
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
    <div className="flex min-h-screen flex-col bg-slate-100 text-slate-900 lg:h-screen lg:overflow-hidden">
      {/* Header */}
      <header className="flex shrink-0 items-center justify-between border-b border-slate-200 bg-white px-5 py-3 shadow-xs">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-slate-900 text-sm font-black text-white">
            WT
          </div>
          <div>
            <h1 className="text-base font-bold tracking-tight text-slate-900">
              Weather-Aware Truck Routing
            </h1>
            <p className="text-xs text-slate-500">
              3-corridor hazard scoring · load-weight wind overrides · 0–48h forecast heatmap
            </p>
          </div>
        </div>
        {analysis && (
          <div className="hidden text-right text-xs text-slate-600 sm:block">
            <div className="font-semibold text-slate-800">
              {analysis.origin.label} → {analysis.destination.label}
            </div>
            <div>
              {analysis.checkpoint_interval_miles} mi checkpoints ·{" "}
              {analysis.load_weight_lbs.toLocaleString()} lb load
            </div>
          </div>
        )}
      </header>

      {/* Main Content */}
      <main className="flex flex-1 flex-col gap-4 p-4 lg:flex-row lg:overflow-hidden">
        {/* Left Sidebar: Form + Recommendation + Route Summaries */}
        <aside className="flex w-full shrink-0 flex-col gap-4 lg:w-[410px] lg:overflow-y-auto lg:pr-1">
          <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
            <h2 className="mb-3 text-xs font-bold uppercase tracking-wider text-slate-500">
              Trip Parameters
            </h2>
            <RouteForm onSubmit={handleAnalyze} isLoading={isLoading} />
          </section>

          {error && (
            <div className="rounded-xl border border-red-200 bg-red-50 p-3.5 text-xs font-medium text-red-800 shadow-xs">
              <div className="font-bold">Analysis Error</div>
              <div className="mt-1">{error}</div>
            </div>
          )}

          {analysis && (
            <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-xs">
              <RecommendationPanel
                analysis={analysis}
                selectedRouteId={selectedRouteId}
                onSelectRoute={setSelectedRouteId}
              />
            </section>
          )}
        </aside>

        {/* Right Area: Interactive Map + 0-48h Slider */}
        <section className="relative flex min-h-[480px] flex-1 flex-col lg:min-h-0">
          <RouteMap
            analysis={analysis}
            selectedRouteId={selectedRouteId}
            onSelectRoute={setSelectedRouteId}
            hourOffset={hourOffset}
            showHeatmap={showHeatmap}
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
              <div className="max-w-md rounded-2xl border border-slate-200/90 bg-white/95 p-5 text-center shadow-xl backdrop-blur-sm">
                <h2 className="text-sm font-bold text-slate-900">
                  Ready to Evaluate Truck Routes
                </h2>
                <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                  Enter an origin, destination, departure time, load weight, and
                  checkpoint interval to compare 3 routes with hourly weather risk
                  and a 0–48 hour corridor heatmap.
                </p>
              </div>
            </div>
          )}
        </section>
      </main>
    </div>
  );
}

export default App;
