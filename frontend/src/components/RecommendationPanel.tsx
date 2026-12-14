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
      <div
        className="rounded-xl border p-3.5"
        style={{
          backgroundColor: "var(--brand-teal-soft)",
          borderColor: "var(--brand-teal)",
        }}
      >
        <div className="flex items-center justify-between gap-2">
          <span
            className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider"
            style={{ color: "var(--brand-teal)" }}
          >
            <span
              className="h-2 w-2 rounded-full"
              style={{ backgroundColor: "var(--brand-teal)" }}
            />
            Recommended Route
          </span>
          <span
            className="rounded-full px-2 py-0.5 text-[11px] font-semibold"
            style={{
              backgroundColor: "var(--bg-surface)",
              color: "var(--text-primary)",
            }}
          >
            {analysis.load_weight_lbs.toLocaleString()} lb
          </span>
        </div>
        <p
          className="mt-2 text-xs leading-relaxed"
          style={{ color: "var(--text-primary)" }}
        >
          {analysis.recommendation_reason}
        </p>
        <p
          className="mt-2 border-t pt-1.5 text-[11px]"
          style={{
            borderColor: "var(--border-subtle)",
            color: "var(--text-secondary)",
          }}
        >
          {analysis.ranking_policy}
        </p>
      </div>

      {/* 3-Route Comparison Cards */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <h3
            className="text-[11px] font-bold uppercase tracking-wider"
            style={{ color: "var(--text-secondary)" }}
          >
            Route Comparison ({analysis.routes.length})
          </h3>
          <span className="text-[11px]" style={{ color: "var(--text-muted)" }}>
            Click a route to inspect
          </span>
        </div>

        {analysis.routes.map((route: RouteOption) => {
          const isSelected = route.id === selectedRouteId;
          const badgeClass = RISK_BADGE_CLASSES[route.summary.max_risk_level];

          return (
            <button
              key={route.id}
              type="button"
              onClick={() => onSelectRoute(route.id)}
              className="w-full rounded-xl border p-3 text-left transition"
              style={{
                backgroundColor: isSelected
                  ? "var(--bg-nested)"
                  : "var(--bg-surface)",
                borderColor: isSelected
                  ? "var(--brand-teal)"
                  : "var(--border-subtle)",
                boxShadow: isSelected
                  ? "0 0 0 1px var(--brand-teal)"
                  : "none",
              }}
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span
                      className="inline-flex h-5 w-5 items-center justify-center rounded-full text-[11px] font-bold text-white"
                      style={{
                        backgroundColor: route.is_recommended
                          ? "var(--brand-teal)"
                          : "var(--text-muted)",
                      }}
                    >
                      {route.rank}
                    </span>
                    <span
                      className="truncate text-sm font-semibold"
                      style={{ color: "var(--text-primary)" }}
                    >
                      {route.name}
                    </span>
                  </div>
                  <div className="mt-1 flex flex-wrap items-center gap-1.5">
                    {route.is_recommended && (
                      <span
                        className="rounded px-1.5 py-0.5 text-[10px] font-bold uppercase text-white"
                        style={{ backgroundColor: "var(--brand-teal)" }}
                      >
                        Recommended
                      </span>
                    )}
                    {isSelected && (
                      <span
                        className="rounded px-1.5 py-0.5 text-[10px] font-bold uppercase"
                        style={{
                          backgroundColor: "var(--brand-mint-soft)",
                          color: "var(--text-primary)",
                        }}
                      >
                        Selected
                      </span>
                    )}
                    {route.is_synthesized && (
                      <span
                        className="rounded px-1.5 py-0.5 text-[10px] font-medium"
                        style={{
                          backgroundColor: "var(--bg-nested)",
                          color: "var(--text-secondary)",
                        }}
                      >
                        Waypoint Detour
                      </span>
                    )}
                    <span
                      className="text-xs"
                      style={{ color: "var(--text-secondary)" }}
                    >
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

              <div
                className="mt-2.5 grid grid-cols-4 gap-1.5 border-t pt-2 text-center"
                style={{ borderColor: "var(--border-subtle)" }}
              >
                <div
                  className="rounded px-1 py-1"
                  style={{ backgroundColor: "var(--bg-nested)" }}
                >
                  <div
                    className="text-[10px] font-medium"
                    style={{ color: "var(--text-muted)" }}
                  >
                    No Travel
                  </div>
                  <div
                    className="text-xs font-bold"
                    style={{
                      color:
                        route.summary.no_travel_miles > 0
                          ? "#FB7185"
                          : "var(--text-primary)",
                    }}
                  >
                    {route.summary.no_travel_miles} mi
                  </div>
                </div>
                <div
                  className="rounded px-1 py-1"
                  style={{ backgroundColor: "var(--bg-nested)" }}
                >
                  <div
                    className="text-[10px] font-medium"
                    style={{ color: "var(--text-muted)" }}
                  >
                    Severe
                  </div>
                  <div
                    className="text-xs font-bold"
                    style={{
                      color:
                        route.summary.severe_miles > 0
                          ? "var(--brand-coral)"
                          : "var(--text-primary)",
                    }}
                  >
                    {route.summary.severe_miles} mi
                  </div>
                </div>
                <div
                  className="rounded px-1 py-1"
                  style={{ backgroundColor: "var(--bg-nested)" }}
                >
                  <div
                    className="text-[10px] font-medium"
                    style={{ color: "var(--text-muted)" }}
                  >
                    High
                  </div>
                  <div
                    className="text-xs font-bold"
                    style={{
                      color:
                        route.summary.high_miles > 0
                          ? "#F97316"
                          : "var(--text-primary)",
                    }}
                  >
                    {route.summary.high_miles} mi
                  </div>
                </div>
                <div
                  className="rounded px-1 py-1"
                  style={{ backgroundColor: "var(--bg-nested)" }}
                >
                  <div
                    className="text-[10px] font-medium"
                    style={{ color: "var(--text-muted)" }}
                  >
                    Avg Risk
                  </div>
                  <div
                    className="text-xs font-bold"
                    style={{ color: "var(--text-primary)" }}
                  >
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
