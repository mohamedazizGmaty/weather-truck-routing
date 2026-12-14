import React from "react";
import type { RouteAnalysisResponse, RouteOption } from "../types/routing";
import { RISK_BADGE_CLASSES, formatDuration } from "../utils/riskStyles";

interface RecommendationPanelProps {
  analysis: RouteAnalysisResponse;
  selectedRouteId: string;
  onSelectRoute: (routeId: string) => void;
}

export const RecommendationPanel: React.FC<RecommendationPanelProps> = ({
  analysis,
  selectedRouteId,
  onSelectRoute,
}) => {
  return (
    <div className="space-y-3">
      {/* Recommendation Banner */}
      <div className="rounded-xl border border-emerald-200 bg-emerald-50/90 p-3.5 shadow-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="inline-flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider text-emerald-800">
            <span className="h-2 w-2 rounded-full bg-emerald-600" />
            Recommended Route
          </span>
          <span className="text-[11px] font-medium text-emerald-700">
            Load: {analysis.load_weight_lbs.toLocaleString()} lb
          </span>
        </div>
        <p className="mt-1.5 text-xs leading-relaxed text-emerald-950">
          {analysis.recommendation_reason}
        </p>
        <p className="mt-2 border-t border-emerald-200/80 pt-1.5 text-[11px] text-emerald-800/90">
          {analysis.ranking_policy}
        </p>
      </div>

      {/* 3-Route Comparison Cards */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h3 className="text-xs font-bold uppercase tracking-wide text-slate-500">
            Route Comparison ({analysis.routes.length})
          </h3>
          <span className="text-[11px] text-slate-400">Click a route to inspect</span>
        </div>

        {analysis.routes.map((route: RouteOption) => {
          const isSelected = route.id === selectedRouteId;
          const badgeClass = RISK_BADGE_CLASSES[route.summary.max_risk_level];

          return (
            <button
              key={route.id}
              type="button"
              onClick={() => onSelectRoute(route.id)}
              className={`w-full rounded-xl border p-3 text-left transition ${
                isSelected
                  ? "border-blue-600 bg-blue-50/60 ring-2 ring-blue-500/20"
                  : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/70"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="inline-flex h-5 w-5 items-center justify-center rounded-full bg-slate-900 text-[11px] font-bold text-white">
                      {route.rank}
                    </span>
                    <span className="truncate text-sm font-semibold text-slate-900">
                      {route.name}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    {route.is_recommended && (
                      <span className="rounded bg-emerald-600 px-1.5 py-0.5 text-[10px] font-bold uppercase text-white">
                        Recommended
                      </span>
                    )}
                    {route.is_synthesized && (
                      <span className="rounded bg-slate-200 px-1.5 py-0.5 text-[10px] font-medium text-slate-700">
                        Waypoint Detour
                      </span>
                    )}
                    <span className="text-xs text-slate-600">
                      {route.distance_miles.toFixed(1)} mi ·{" "}
                      {formatDuration(route.duration_minutes)}
                    </span>
                  </div>
                </div>

                <span
                  className={`shrink-0 rounded-full border px-2 py-0.5 text-[11px] font-semibold ${badgeClass}`}
                >
                  Max: {route.summary.max_risk_level}
                </span>
              </div>

              <div className="mt-2.5 grid grid-cols-4 gap-1.5 border-t border-slate-100 pt-2 text-center">
                <div className="rounded bg-slate-50 px-1 py-1">
                  <div className="text-[10px] font-medium text-slate-500">No Travel</div>
                  <div
                    className={`text-xs font-bold ${
                      route.summary.no_travel_miles > 0
                        ? "text-purple-700"
                        : "text-slate-700"
                    }`}
                  >
                    {route.summary.no_travel_miles} mi
                  </div>
                </div>
                <div className="rounded bg-slate-50 px-1 py-1">
                  <div className="text-[10px] font-medium text-slate-500">Severe</div>
                  <div
                    className={`text-xs font-bold ${
                      route.summary.severe_miles > 0 ? "text-red-600" : "text-slate-700"
                    }`}
                  >
                    {route.summary.severe_miles} mi
                  </div>
                </div>
                <div className="rounded bg-slate-50 px-1 py-1">
                  <div className="text-[10px] font-medium text-slate-500">High</div>
                  <div
                    className={`text-xs font-bold ${
                      route.summary.high_miles > 0 ? "text-orange-600" : "text-slate-700"
                    }`}
                  >
                    {route.summary.high_miles} mi
                  </div>
                </div>
                <div className="rounded bg-slate-50 px-1 py-1">
                  <div className="text-[10px] font-medium text-slate-500">Avg Risk</div>
                  <div className="text-xs font-bold text-slate-800">
                    {route.summary.avg_risk_score.toFixed(2)}
                  </div>
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
