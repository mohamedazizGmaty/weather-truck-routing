export type RiskLevel = "Low" | "Moderate" | "High" | "Severe" | "No Travel";

export interface GeoLocationInfo {
  label: string;
  lat: number;
  lon: number;
}

export interface Checkpoint {
  index: number;
  mile_marker: number;
  lat: number;
  lon: number;
  hours_from_departure: number;
  eta_iso: string;
  is_origin: boolean;
  is_destination: boolean;
  segment_miles: number;
  wind_mph: number;
  rain_in_hr: number;
  snow_in_hr: number;
  risk_level: RiskLevel;
  risk_score: number;
  wind_risk: RiskLevel;
  rain_risk: RiskLevel;
  snow_risk: RiskLevel;
  risk_drivers: string[];
  load_rule_triggered: string | null;
}

export interface RouteSummary {
  no_travel_miles: number;
  severe_miles: number;
  high_miles: number;
  moderate_miles: number;
  low_miles: number;
  avg_risk_score: number;
  max_risk_level: RiskLevel;
}

export interface RouteOption {
  id: string;
  name: string;
  is_synthesized: boolean;
  distance_miles: number;
  duration_minutes: number;
  geometry: [number, number][];
  checkpoints: Checkpoint[];
  summary: RouteSummary;
  rank: number;
  is_recommended: boolean;
}

export interface HeatmapPoint {
  lat: number;
  lon: number;
  risk_score: number;
  risk_level: RiskLevel;
  wind_mph: number;
  rain_in_hr: number;
  snow_in_hr: number;
}

export interface HeatmapSlice {
  hour_offset: number;
  timestamp: string;
  points: HeatmapPoint[];
}

export interface RouteAnalysisResponse {
  origin: GeoLocationInfo;
  destination: GeoLocationInfo;
  departure_time: string;
  load_weight_lbs: number;
  checkpoint_interval_miles: number;
  recommended_route_id: string;
  recommendation_reason: string;
  ranking_policy: string;
  routes: RouteOption[];
  heatmap_slices: HeatmapSlice[];
  weather_notice?: string | null;
}

export interface RouteAnalyzeRequest {
  origin: string;
  destination: string;
  departure_time: string;
  load_weight_lbs: number;
  checkpoint_interval_miles: 10 | 25 | 50;
}
