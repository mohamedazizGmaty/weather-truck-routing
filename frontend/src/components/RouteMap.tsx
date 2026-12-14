import React, { useEffect, useMemo, useRef } from "react";
import L from "leaflet";
import {
  CircleMarker,
  MapContainer,
  Polyline,
  Popup,
  TileLayer,
  useMap,
} from "react-leaflet";
import type { ResolvedTheme } from "../hooks/useTheme";
import type {
  Checkpoint,
  HeatmapPoint,
  RouteAnalysisResponse,
  RouteOption,
} from "../types/routing";
import {
  RISK_BADGE_CLASSES,
  RISK_COLORS,
  formatDuration,
  formatTimestamp,
} from "../utils/riskStyles";

interface RouteMapProps {
  analysis: RouteAnalysisResponse | null;
  selectedRouteId: string;
  onSelectRoute: (routeId: string) => void;
  hourOffset: number;
  showHeatmap: boolean;
  theme: ResolvedTheme;
}

const HEATMAP_RGBA: Record<number, [number, number, number, number]> = {
  1: [0, 148, 142, 0.28], // Low - Spotter Teal
  2: [245, 158, 11, 0.45], // Moderate - Amber
  3: [249, 115, 22, 0.58], // High - Orange
  4: [255, 84, 104, 0.72], // Severe - Spotter Coral
  5: [217, 27, 92, 0.85], // No Travel - Crimson Alert
};

const drawHeatmapCanvas = (
  map: L.Map,
  canvas: HTMLCanvasElement,
  points: HeatmapPoint[],
  visible: boolean
) => {
  const size = map.getSize();
  const topLeft = map.containerPointToLayerPoint([0, 0]);
  L.DomUtil.setPosition(canvas, topLeft);

  if (canvas.width !== size.x || canvas.height !== size.y) {
    canvas.width = size.x;
    canvas.height = size.y;
  }

  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  if (!visible || points.length === 0) return;

  const zoom = map.getZoom();
  const radius = Math.max(18, Math.min(54, zoom * 4.5));

  for (const pt of points) {
    const containerPt = map.latLngToContainerPoint([pt.lat, pt.lon]);
    if (
      containerPt.x < -radius ||
      containerPt.y < -radius ||
      containerPt.x > size.x + radius ||
      containerPt.y > size.y + radius
    ) {
      continue;
    }

    const [r, g, b, alpha] = HEATMAP_RGBA[pt.risk_score] || HEATMAP_RGBA[1];
    const grad = ctx.createRadialGradient(
      containerPt.x,
      containerPt.y,
      2,
      containerPt.x,
      containerPt.y,
      radius
    );
    grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, ${alpha})`);
    grad.addColorStop(0.55, `rgba(${r}, ${g}, ${b}, ${alpha * 0.45})`);
    grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);

    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(containerPt.x, containerPt.y, radius, 0, Math.PI * 2);
    ctx.fill();
  }
};

/**
 * Custom HTML5 Canvas overlay for Leaflet that draws smooth radial weather risk
 * heatmaps in memory on every slider tick (0-48h) and map pan/zoom.
 */
const CorridorHeatmapOverlay: React.FC<{
  points: HeatmapPoint[];
  visible: boolean;
}> = ({ points, visible }) => {
  const map = useMap();
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const pointsRef = useRef<HeatmapPoint[]>(points);
  const visibleRef = useRef<boolean>(visible);

  useEffect(() => {
    const pane = map.getPane("overlayPane");
    if (!pane) return;

    const canvas = document.createElement("canvas");
    canvas.style.position = "absolute";
    canvas.style.top = "0";
    canvas.style.left = "0";
    canvas.style.pointerEvents = "none";
    canvas.style.zIndex = "250";
    pane.appendChild(canvas);
    canvasRef.current = canvas;

    let rafId = 0;

    const scheduleDraw = () => {
      cancelAnimationFrame(rafId);
      rafId = requestAnimationFrame(() => {
        drawHeatmapCanvas(map, canvas, pointsRef.current, visibleRef.current);
      });
    };

    map.on("move zoom viewreset resize", scheduleDraw);
    scheduleDraw();

    return () => {
      cancelAnimationFrame(rafId);
      map.off("move zoom viewreset resize", scheduleDraw);
      canvas.remove();
      canvasRef.current = null;
    };
  }, [map]);

  // Update refs and redraw when slider hour or visibility changes
  useEffect(() => {
    pointsRef.current = points;
    visibleRef.current = visible;
    if (canvasRef.current) {
      drawHeatmapCanvas(map, canvasRef.current, points, visible);
    }
  }, [map, points, visible]);

  return null;
};

const FitRouteBounds: React.FC<{ routes: RouteOption[] }> = ({ routes }) => {
  const map = useMap();

  useEffect(() => {
    if (routes.length === 0) return;
    const allCoords: [number, number][] = [];
    for (const r of routes) {
      for (let i = 0; i < r.geometry.length; i += 5) {
        allCoords.push(r.geometry[i]);
      }
      if (r.geometry.length > 0) {
        allCoords.push(r.geometry[r.geometry.length - 1]);
      }
    }
    if (allCoords.length > 0) {
      const bounds = L.latLngBounds(allCoords);
      map.fitBounds(bounds, { padding: [45, 45] });
    }
  }, [map, routes]);

  return null;
};

const StaticRoutesAndCheckpoints: React.FC<{
  routes: RouteOption[];
  selectedRouteId: string;
  onSelectRoute: (routeId: string) => void;
  theme: ResolvedTheme;
}> = React.memo(({ routes, selectedRouteId, onSelectRoute, theme }) => {
  // Render unselected routes first, then selected route on top
  const orderedRoutes = useMemo(() => {
    return [...routes].sort((a, b) => {
      if (a.id === selectedRouteId) return 1;
      if (b.id === selectedRouteId) return -1;
      if (a.is_recommended) return 1;
      if (b.is_recommended) return -1;
      return 0;
    });
  }, [routes, selectedRouteId]);

  const selectedRoute = useMemo(
    () => routes.find((r) => r.id === selectedRouteId) || null,
    [routes, selectedRouteId]
  );

  const selectedColor = theme === "dark" ? "#38BDF8" : "#0284C7";
  const recommendedColor = theme === "dark" ? "#00B8B0" : "#007B76";
  const altColor = theme === "dark" ? "#64748B" : "#64748B";
  const markerBorder = theme === "dark" ? "#071322" : "#0F172A";

  return (
    <>
      {orderedRoutes.map((route) => {
        const isSelected = route.id === selectedRouteId;
        const isRecommended = route.is_recommended;
        const strokeColor = isSelected
          ? selectedColor
          : isRecommended
            ? recommendedColor
            : altColor;

        return (
          <Polyline
            key={route.id}
            positions={route.geometry}
            pathOptions={{
              color: strokeColor,
              weight: isSelected ? 6 : isRecommended ? 5 : 3.5,
              opacity: isSelected ? 0.95 : isRecommended ? 0.85 : 0.55,
              dashArray: isSelected || isRecommended ? undefined : "7 6",
            }}
            eventHandlers={{
              click: () => onSelectRoute(route.id),
            }}
          >
            <Popup>
              <div className="min-w-[200px] space-y-1 text-xs">
                <div className="font-bold">{route.name}</div>
                <div style={{ color: "var(--text-secondary)" }}>
                  {route.distance_miles.toFixed(1)} mi ·{" "}
                  {formatDuration(route.duration_minutes)}
                </div>
                <div className="pt-1">
                  No Travel: <b>{route.summary.no_travel_miles} mi</b> · Severe:{" "}
                  <b>{route.summary.severe_miles} mi</b> · High:{" "}
                  <b>{route.summary.high_miles} mi</b>
                </div>
              </div>
            </Popup>
          </Polyline>
        );
      })}

      {/* Checkpoints for the currently selected route */}
      {selectedRoute?.checkpoints.map((cp: Checkpoint) => {
        const color = RISK_COLORS[cp.risk_level];
        return (
          <CircleMarker
            key={`${selectedRoute.id}-cp-${cp.index}`}
            center={[cp.lat, cp.lon]}
            radius={cp.is_origin || cp.is_destination ? 8 : 6}
            pathOptions={{
              color: markerBorder,
              weight: 1.5,
              fillColor: color,
              fillOpacity: 0.95,
            }}
          >
            <Popup>
              <div className="min-w-[235px] space-y-1.5 text-xs">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold">
                    {cp.is_origin
                      ? "Origin (Mile 0)"
                      : cp.is_destination
                        ? `Destination (Mile ${cp.mile_marker})`
                        : `Mile ${cp.mile_marker}`}
                  </span>
                  <span
                    className={`rounded-full border px-2 py-0.5 text-[10px] font-bold ${
                      RISK_BADGE_CLASSES[cp.risk_level]
                    }`}
                  >
                    {cp.risk_level}
                  </span>
                </div>

                <div
                  className="text-[11px]"
                  style={{ color: "var(--text-secondary)" }}
                >
                  <div>
                    ETA: <b>{formatTimestamp(cp.eta_iso)}</b> (+
                    {cp.hours_from_departure.toFixed(1)}h)
                  </div>
                  <div>Segment: {cp.segment_miles} mi</div>
                </div>

                <div
                  className="grid grid-cols-3 gap-1 rounded p-1.5 text-center"
                  style={{ backgroundColor: "var(--bg-nested)" }}
                >
                  <div>
                    <div
                      className="text-[10px]"
                      style={{ color: "var(--text-muted)" }}
                    >
                      Wind
                    </div>
                    <div className="font-semibold">{cp.wind_mph} mph</div>
                  </div>
                  <div>
                    <div
                      className="text-[10px]"
                      style={{ color: "var(--text-muted)" }}
                    >
                      Rain
                    </div>
                    <div className="font-semibold">{cp.rain_in_hr} in/h</div>
                  </div>
                  <div>
                    <div
                      className="text-[10px]"
                      style={{ color: "var(--text-muted)" }}
                    >
                      Snow
                    </div>
                    <div className="font-semibold">{cp.snow_in_hr} in/h</div>
                  </div>
                </div>

                {cp.risk_drivers.length > 0 && (
                  <div
                    className="text-[11px]"
                    style={{ color: "var(--text-secondary)" }}
                  >
                    Drivers:{" "}
                    <span className="font-semibold capitalize">
                      {cp.risk_drivers.join(", ")}
                    </span>
                  </div>
                )}

                {cp.load_rule_triggered && (
                  <div
                    className="rounded border px-2 py-1 text-[11px] font-medium"
                    style={{
                      backgroundColor: "var(--brand-coral-soft)",
                      borderColor: "var(--brand-coral)",
                      color: "var(--text-primary)",
                    }}
                  >
                    {cp.load_rule_triggered}
                  </div>
                )}
              </div>
            </Popup>
          </CircleMarker>
        );
      })}
    </>
  );
});

StaticRoutesAndCheckpoints.displayName = "StaticRoutesAndCheckpoints";

export const RouteMap: React.FC<RouteMapProps> = ({
  analysis,
  selectedRouteId,
  onSelectRoute,
  hourOffset,
  showHeatmap,
  theme,
}) => {
  const activeSlicePoints = useMemo(() => {
    if (!analysis || !analysis.heatmap_slices.length) return [];
    return (
      analysis.heatmap_slices[hourOffset]?.points ||
      analysis.heatmap_slices[0].points
    );
  }, [analysis, hourOffset]);

  const tileUrl = "https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png";
  const tileAttribution =
    '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>';

  return (
    <div
      className="relative h-full w-full overflow-hidden rounded-2xl border"
      style={{
        backgroundColor: "var(--bg-nested)",
        borderColor: "var(--border-subtle)",
        boxShadow: "var(--shadow-card)",
      }}
    >
      <MapContainer
        center={[39.8283, -98.5795]}
        zoom={4}
        className="h-full w-full"
        preferCanvas={true}
      >
        <TileLayer attribution={tileAttribution} url={tileUrl} />

        {analysis && (
          <>
            <FitRouteBounds routes={analysis.routes} />
            <CorridorHeatmapOverlay
              points={activeSlicePoints}
              visible={showHeatmap}
            />
            <StaticRoutesAndCheckpoints
              routes={analysis.routes}
              selectedRouteId={selectedRouteId}
              onSelectRoute={onSelectRoute}
              theme={theme}
            />
          </>
        )}
      </MapContainer>

      {/* Risk & Route Legend */}
      <div
        className="pointer-events-auto absolute top-3 right-3 z-[400] rounded-xl border p-3 text-[11px] backdrop-blur-md"
        style={{
          backgroundColor: "var(--bg-surface)",
          borderColor: "var(--border-strong)",
          boxShadow: "var(--shadow-float)",
        }}
      >
        <div
          className="mb-1.5 text-[10px] font-bold uppercase tracking-wider"
          style={{ color: "var(--text-secondary)" }}
        >
          Risk Severity
        </div>
        <div className="space-y-1">
          {(["Low", "Moderate", "High", "Severe", "No Travel"] as const).map(
            (level) => (
              <div key={level} className="flex items-center gap-2">
                <span
                  className="inline-block h-2.5 w-2.5 rounded-full"
                  style={{ backgroundColor: RISK_COLORS[level] }}
                />
                <span
                  className="font-medium"
                  style={{ color: "var(--text-primary)" }}
                >
                  {level}
                </span>
              </div>
            )
          )}
        </div>
        <div
          className="mt-2 space-y-1 border-t pt-1.5 text-[10px]"
          style={{
            borderColor: "var(--border-subtle)",
            color: "var(--text-secondary)",
          }}
        >
          <div className="flex items-center gap-1.5">
            <span
              className="inline-block h-1 w-4 rounded"
              style={{
                backgroundColor: theme === "dark" ? "#38BDF8" : "#0284C7",
              }}
            />
            Selected Route
          </div>
          <div className="flex items-center gap-1.5">
            <span
              className="inline-block h-1 w-4 rounded"
              style={{
                backgroundColor: theme === "dark" ? "#00B8B0" : "#007B76",
              }}
            />
            Recommended
          </div>
          <div className="flex items-center gap-1.5">
            <span className="inline-block h-0.5 w-4 border-t-2 border-dashed border-slate-500" />
            Alternative
          </div>
        </div>
      </div>
    </div>
  );
};
