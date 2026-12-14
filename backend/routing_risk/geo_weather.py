"""Geocoding, 3-route generation, polyline interpolation, and Open-Meteo weather client."""

from __future__ import annotations

import math
import os
import re
import time
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone
from functools import lru_cache
from typing import Any

import requests
from django.core.cache import cache

from routing_risk.rules import (
    aggregate_route_risk,
    cm_to_inches,
    compute_segment_miles,
    evaluate_checkpoint_risk,
    kmh_to_mph,
    mm_to_inches,
    rank_routes_and_explain,
)

EARTH_RADIUS_MILES = 3958.7613
METERS_PER_MILE = 1609.344
HTTP_TIMEOUT_SECONDS = 15
WEATHER_CACHE_TTL_SECONDS = 1800  # 30 minutes
WEATHER_FALLBACK_CACHE_TTL_SECONDS = 43200  # 12 hours
COORD_BUCKET_DECIMALS = 1  # ~0.1 deg (~5-7 miles) deduplication grid
RATE_LIMIT_DEFAULT_BACKOFF_SECONDS = 1.5
RATE_LIMIT_MAX_BACKOFF_SECONDS = 3.0

OPEN_METEO_GEOCODE_URL = "https://geocoding-api.open-meteo.com/v1/search"
NOMINATIM_GEOCODE_URL = "https://nominatim.openstreetmap.org/search"
OSRM_ROUTE_URL = "https://router.project-osrm.org/route/v1/driving"
OPEN_METEO_FORECAST_URL = os.getenv(
    "OPEN_METEO_FORECAST_URL",
    "https://api.open-meteo.com/v1/forecast",
)

_COORD_RE = re.compile(
    r"^\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$"
)


class RoutingValidationError(ValueError):
    """Raised when resolved route inputs are invalid (e.g. identical origin/destination)."""


class RoutingServiceError(Exception):
    """Raised when an external geocoding, routing, or weather service fails."""

    def __init__(self, message: str, status_code: int = 502) -> None:
        super().__init__(message)
        self.status_code = status_code


@dataclass(frozen=True)
class GeoPoint:
    lat: float
    lon: float
    label: str


def haversine_miles(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Great-circle distance in miles between two (lat, lon) points."""
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lon2 - lon1)
    a = (
        math.sin(d_phi / 2.0) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2.0) ** 2
    )
    c = 2.0 * math.atan2(math.sqrt(a), math.sqrt(max(0.0, 1.0 - a)))
    return EARTH_RADIUS_MILES * c


def geocode_location(query: str) -> GeoPoint:
    """Resolve a location string or 'lat, lon' pair into a GeoPoint."""
    cleaned = query.strip()
    if not cleaned:
        raise RoutingServiceError("Location query cannot be empty.")
    return _geocode_location_cached(cleaned.lower(), cleaned)


@lru_cache(maxsize=256)
def _geocode_location_cached(_cache_key: str, cleaned: str) -> GeoPoint:
    coord_match = _COORD_RE.match(cleaned)
    if coord_match:
        lat = float(coord_match.group(1))
        lon = float(coord_match.group(2))
        if not (-90.0 <= lat <= 90.0 and -180.0 <= lon <= 180.0):
            raise RoutingServiceError(f"Coordinates out of range: {cleaned}")
        return GeoPoint(lat=lat, lon=lon, label=f"{lat:.4f}, {lon:.4f}")

    # Primary: Open-Meteo Geocoding API
    try:
        resp = requests.get(
            OPEN_METEO_GEOCODE_URL,
            params={"name": cleaned, "count": 1, "language": "en", "format": "json"},
            timeout=HTTP_TIMEOUT_SECONDS,
        )
        if resp.ok:
            results = resp.json().get("results") or []
            if results:
                top = results[0]
                parts = [top.get("name"), top.get("admin1"), top.get("country_code")]
                label = ", ".join(p for p in parts if p)
                return GeoPoint(
                    lat=float(top["latitude"]),
                    lon=float(top["longitude"]),
                    label=label or cleaned,
                )
    except requests.RequestException:
        pass

    # Fallback: Nominatim (handles street addresses, zip codes, US state names)
    try:
        resp = requests.get(
            NOMINATIM_GEOCODE_URL,
            params={"q": cleaned, "format": "json", "limit": 1},
            headers={"User-Agent": "weather-truck-routing/1.0"},
            timeout=HTTP_TIMEOUT_SECONDS,
        )
        resp.raise_for_status()
        results = resp.json()
        if results:
            top = results[0]
            return GeoPoint(
                lat=float(top["lat"]),
                lon=float(top["lon"]),
                label=top.get("display_name", cleaned),
            )
    except requests.RequestException as exc:
        raise RoutingServiceError(
            f"Geocoding service failed for '{cleaned}': {exc}"
        ) from exc

    raise RoutingServiceError(
        f"Could not find location '{cleaned}'. Try 'City, State' or 'lat, lon'."
    )


def _fetch_osrm_routes(
    waypoints: list[tuple[float, float]], alternatives: int = 3
) -> list[dict[str, Any]]:
    """Call OSRM driving route API with (lat, lon) waypoints."""
    coords = ";".join(f"{lon:.6f},{lat:.6f}" for lat, lon in waypoints)
    url = f"{OSRM_ROUTE_URL}/{coords}"
    params = {
        "alternatives": alternatives if len(waypoints) == 2 else "false",
        "overview": "full",
        "geometries": "geojson",
        "steps": "false",
    }
    try:
        resp = requests.get(url, params=params, timeout=HTTP_TIMEOUT_SECONDS)
        resp.raise_for_status()
        data = resp.json()
    except requests.RequestException as exc:
        raise RoutingServiceError(f"Routing service error: {exc}") from exc

    if data.get("code") != "Ok" or not data.get("routes"):
        raise RoutingServiceError(
            f"Routing provider returned no routes: {data.get('message', data.get('code'))}"
        )
    return data["routes"]


def _midpoint_offset_waypoint(
    origin: GeoPoint, destination: GeoPoint, side: int, offset_fraction: float = 0.14
) -> tuple[float, float]:
    """Compute a perpendicular offset waypoint around the midpoint for detour synthesis."""
    mid_lat = (origin.lat + destination.lat) / 2.0
    mid_lon = (origin.lon + destination.lon) / 2.0
    d_lat = destination.lat - origin.lat
    d_lon = destination.lon - origin.lon
    # Perpendicular vector in (lat, lon) space
    perp_lat = -d_lon * side * offset_fraction
    perp_lon = d_lat * side * offset_fraction
    # Clamp latitude to valid bounds
    wp_lat = max(-85.0, min(85.0, mid_lat + perp_lat))
    wp_lon = ((mid_lon + perp_lon + 180.0) % 360.0) - 180.0
    return wp_lat, wp_lon


def _route_signature(coords_lat_lon: list[list[float]]) -> tuple[float, float, int]:
    """Coarse signature to detect duplicate routes."""
    if not coords_lat_lon:
        return (0.0, 0.0, 0)
    mid = coords_lat_lon[len(coords_lat_lon) // 2]
    return (round(mid[0], 2), round(mid[1], 2), len(coords_lat_lon) // 10)


def fetch_three_routes(
    origin: GeoPoint, destination: GeoPoint
) -> list[dict[str, Any]]:
    """Fetch 3 distinct driving routes between origin and destination.

    If OSRM returns fewer than 3 distinct alternatives, synthesizes clean
    perpendicular waypoint detours and labels them clearly.
    """
    raw_routes = _fetch_osrm_routes(
        [(origin.lat, origin.lon), (destination.lat, destination.lon)],
        alternatives=3,
    )

    collected: list[dict[str, Any]] = []
    seen_sigs: set[tuple[float, float, int]] = set()

    for idx, r in enumerate(raw_routes):
        # GeoJSON coordinates are [lon, lat]; convert to [lat, lon] for Leaflet
        lat_lon = [[c[1], c[0]] for c in r["geometry"]["coordinates"]]
        sig = _route_signature(lat_lon)
        if sig in seen_sigs:
            continue
        seen_sigs.add(sig)
        label = (
            "Route 1 (Primary Corridor)"
            if idx == 0
            else f"Route {len(collected) + 1} (Provider Alternative)"
        )
        collected.append(
            {
                "id": f"route-{len(collected) + 1}",
                "name": label,
                "is_synthesized": False,
                "distance_miles": round(r["distance"] / METERS_PER_MILE, 2),
                "duration_minutes": round(r["duration"] / 60.0, 1),
                "geometry": lat_lon,
            }
        )
        if len(collected) == 3:
            return collected

    # Synthesize waypoint detours until we have 3 distinct routes
    detour_specs = [
        (1, 0.14, "Northern/Left Detour"),
        (-1, 0.14, "Southern/Right Detour"),
        (1, 0.24, "Wide Detour A"),
        (-1, 0.24, "Wide Detour B"),
    ]
    for side, frac, desc in detour_specs:
        if len(collected) >= 3:
            break
        wp = _midpoint_offset_waypoint(origin, destination, side, frac)
        try:
            detour_routes = _fetch_osrm_routes(
                [(origin.lat, origin.lon), wp, (destination.lat, destination.lon)],
                alternatives=1,
            )
        except RoutingServiceError:
            continue

        r = detour_routes[0]
        lat_lon = [[c[1], c[0]] for c in r["geometry"]["coordinates"]]
        sig = _route_signature(lat_lon)
        if sig in seen_sigs:
            continue
        seen_sigs.add(sig)
        collected.append(
            {
                "id": f"route-{len(collected) + 1}",
                "name": f"Route {len(collected) + 1} ({desc})",
                "is_synthesized": True,
                "distance_miles": round(r["distance"] / METERS_PER_MILE, 2),
                "duration_minutes": round(r["duration"] / 60.0, 1),
                "geometry": lat_lon,
            }
        )

    # Last-resort synthetic geometry clone with slight offset if OSRM detour failed
    while len(collected) < 3 and collected:
        base = collected[0]
        idx = len(collected) + 1
        side = 1 if idx % 2 == 0 else -1
        shifted = []
        n_pts = len(base["geometry"])
        for i, (lat, lon) in enumerate(base["geometry"]):
            t = i / max(1, n_pts - 1)
            bell = math.sin(math.pi * t)
            shifted.append([round(lat + side * 0.08 * bell, 6), round(lon, 6)])
        collected.append(
            {
                "id": f"route-{idx}",
                "name": f"Route {idx} (Synthesized Corridor)",
                "is_synthesized": True,
                "distance_miles": round(base["distance_miles"] * 1.04, 2),
                "duration_minutes": round(base["duration_minutes"] * 1.05, 1),
                "geometry": shifted,
            }
        )

    return collected


def sample_route_checkpoints(
    geometry_lat_lon: list[list[float]],
    total_distance_miles: float,
    total_duration_minutes: float,
    interval_miles: int,
    departure_dt: datetime,
) -> list[dict[str, Any]]:
    """Sample checkpoints every `interval_miles` along a polyline with interpolated ETAs."""
    if not geometry_lat_lon:
        return []

    # Build cumulative haversine distances along vertices
    cum_miles = [0.0]
    for i in range(1, len(geometry_lat_lon)):
        p1 = geometry_lat_lon[i - 1]
        p2 = geometry_lat_lon[i]
        cum_miles.append(cum_miles[-1] + haversine_miles(p1[0], p1[1], p2[0], p2[1]))

    raw_total = cum_miles[-1]
    scale = (total_distance_miles / raw_total) if raw_total > 0 else 1.0
    scaled_cum = [d * scale for d in cum_miles]
    effective_total = total_distance_miles if total_distance_miles > 0 else raw_total

    # Target mile markers: 0, interval, 2*interval, ..., plus final destination
    targets: list[float] = [0.0]
    m = float(interval_miles)
    while m < effective_total - 0.5:
        targets.append(round(m, 2))
        m += interval_miles
    if effective_total > 0.5:
        targets.append(round(effective_total, 2))

    checkpoints: list[dict[str, Any]] = []
    seg_idx = 0
    for idx, target_mile in enumerate(targets):
        while seg_idx < len(scaled_cum) - 2 and scaled_cum[seg_idx + 1] < target_mile:
            seg_idx += 1

        d0 = scaled_cum[seg_idx]
        d1 = scaled_cum[seg_idx + 1] if seg_idx + 1 < len(scaled_cum) else d0
        p0 = geometry_lat_lon[seg_idx]
        p1 = (
            geometry_lat_lon[seg_idx + 1]
            if seg_idx + 1 < len(geometry_lat_lon)
            else p0
        )

        frac = (target_mile - d0) / (d1 - d0) if d1 > d0 else 0.0
        frac = max(0.0, min(1.0, frac))
        lat = p0[0] + frac * (p1[0] - p0[0])
        lon = p0[1] + frac * (p1[1] - p0[1])

        ratio = (target_mile / effective_total) if effective_total > 0 else 0.0
        hours_from_dep = (total_duration_minutes / 60.0) * ratio
        eta_dt = departure_dt + timedelta(hours=hours_from_dep)

        checkpoints.append(
            {
                "index": idx,
                "mile_marker": round(target_mile, 1),
                "lat": round(lat, 5),
                "lon": round(lon, 5),
                "hours_from_departure": round(hours_from_dep, 2),
                "eta_dt": eta_dt,
                "eta_iso": eta_dt.isoformat(),
                "is_origin": idx == 0,
                "is_destination": idx == len(targets) - 1,
            }
        )

    return checkpoints


def _parse_open_meteo_hourly(
    location_payload: dict[str, Any]
) -> dict[datetime, tuple[float, float, float]]:
    """Map UTC hour datetime -> (wind_mph, rain_in_hr, snow_in_hr)."""
    hourly = location_payload.get("hourly") or {}
    times = hourly.get("time") or []
    winds = hourly.get("wind_speed_10m") or []
    rains = hourly.get("rain") or []
    snows = hourly.get("snowfall") or []

    parsed: dict[datetime, tuple[float, float, float]] = {}
    for i, t_str in enumerate(times):
        dt = datetime.fromisoformat(t_str).replace(tzinfo=timezone.utc)
        w_kmh = float(winds[i]) if i < len(winds) and winds[i] is not None else 0.0
        r_mm = float(rains[i]) if i < len(rains) and rains[i] is not None else 0.0
        s_cm = float(snows[i]) if i < len(snows) and snows[i] is not None else 0.0
        parsed[dt] = (
            round(kmh_to_mph(w_kmh), 2),
            round(mm_to_inches(r_mm), 3),
            round(cm_to_inches(s_cm), 3),
        )
    return parsed


def _lookup_hour_weather(
    hourly_map: dict[datetime, tuple[float, float, float]], target_dt: datetime
) -> tuple[float, float, float]:
    """Find the closest hourly forecast entry for target_dt (UTC)."""
    target_utc = target_dt.astimezone(timezone.utc)
    floored = target_utc.replace(minute=0, second=0, microsecond=0)
    if target_utc.minute >= 30:
        floored += timedelta(hours=1)
    if floored in hourly_map:
        return hourly_map[floored]
    if not hourly_map:
        return (0.0, 0.0, 0.0)
    closest_dt = min(hourly_map.keys(), key=lambda k: abs((k - target_utc).total_seconds()))
    return hourly_map[closest_dt]


def _bucket_coord(lat: float, lon: float) -> tuple[float, float]:
    """Bucket coordinates to ~0.1 deg (~5-7 mi) so nearby checkpoints share one lookup."""
    return (
        round(lat, COORD_BUCKET_DECIMALS),
        round(lon, COORD_BUCKET_DECIMALS),
    )


def _weather_cache_key(
    bucket: tuple[float, float], start_date: str, end_date: str
) -> str:
    return f"om_hourly:{bucket[0]:.1f}:{bucket[1]:.1f}:{start_date}:{end_date}"


def _weather_fallback_cache_key(bucket: tuple[float, float]) -> str:
    return f"om_hourly_fallback:{bucket[0]:.1f}:{bucket[1]:.1f}"


def _parse_retry_after(header_value: str | None) -> float:
    if not header_value:
        return RATE_LIMIT_DEFAULT_BACKOFF_SECONDS
    try:
        parsed = float(header_value.strip())
    except ValueError:
        return RATE_LIMIT_DEFAULT_BACKOFF_SECONDS
    return max(0.5, min(RATE_LIMIT_MAX_BACKOFF_SECONDS, parsed))


def _request_open_meteo_with_retry(params: dict[str, str]) -> Any:
    """Query Open-Meteo with one short backoff retry on HTTP 429."""
    for attempt in range(2):
        try:
            resp = requests.get(
                OPEN_METEO_FORECAST_URL,
                params=params,
                timeout=HTTP_TIMEOUT_SECONDS,
            )
        except requests.RequestException as exc:
            raise RoutingServiceError(
                "Weather service is temporarily unavailable.",
                status_code=502,
            ) from exc

        if resp.status_code == 429:
            if attempt == 0:
                time.sleep(_parse_retry_after(resp.headers.get("Retry-After")))
                continue
            raise RoutingServiceError(
                "Weather forecast service is temporarily rate-limited. "
                "Please retry in a few seconds.",
                status_code=503,
            )

        if not resp.ok:
            raise RoutingServiceError(
                f"Weather service returned HTTP {resp.status_code}.",
                status_code=502,
            )

        try:
            return resp.json()
        except ValueError as exc:
            raise RoutingServiceError(
                "Weather service returned invalid JSON.",
                status_code=502,
            ) from exc

    raise RoutingServiceError(
        "Weather forecast service is temporarily rate-limited.",
        status_code=503,
    )


class WeatherBatchResult(list):
    """List of hourly weather maps with an optional rate-limit fallback notice."""

    def __init__(self, items, weather_notice: str | None = None) -> None:
        super().__init__(items)
        self.weather_notice = weather_notice


def fetch_hourly_weather_batch(
    points: list[tuple[float, float]],
    start_dt: datetime,
    end_dt: datetime,
) -> WeatherBatchResult:
    """Fetch Open-Meteo hourly weather with 0.1-deg deduplication, 30m TTL cache,
    12h fallback cache on 429, and single retry."""
    if not points:
        return WeatherBatchResult([])

    start_date = start_dt.astimezone(timezone.utc).date().isoformat()
    end_date = end_dt.astimezone(timezone.utc).date().isoformat()

    point_buckets = [_bucket_coord(lat, lon) for lat, lon in points]
    bucket_maps: dict[tuple[float, float], dict[datetime, tuple[float, float, float]]] = {}
    missing_buckets: list[tuple[float, float]] = []
    weather_notice: str | None = None

    for bucket in point_buckets:
        if bucket in bucket_maps:
            continue
        cached = cache.get(_weather_cache_key(bucket, start_date, end_date))
        if cached is not None:
            bucket_maps[bucket] = cached
        elif bucket not in missing_buckets:
            missing_buckets.append(bucket)

    batch_size = 45
    for i in range(0, len(missing_buckets), batch_size):
        chunk = missing_buckets[i : i + batch_size]
        lats = ",".join(f"{lat:.1f}" for lat, _ in chunk)
        lons = ",".join(f"{lon:.1f}" for _, lon in chunk)
        try:
            payload = _request_open_meteo_with_retry(
                {
                    "latitude": lats,
                    "longitude": lons,
                    "hourly": "wind_speed_10m,rain,snowfall",
                    "timezone": "UTC",
                    "start_date": start_date,
                    "end_date": end_date,
                }
            )
        except RoutingServiceError as exc:
            if exc.status_code == 503:
                fallback_hits: dict[
                    tuple[float, float], dict[datetime, tuple[float, float, float]]
                ] = {}
                for bucket in chunk:
                    fb = cache.get(_weather_fallback_cache_key(bucket))
                    if fb is not None:
                        fallback_hits[bucket] = fb
                if len(fallback_hits) == len(chunk):
                    bucket_maps.update(fallback_hits)
                    weather_notice = (
                        "Showing cached forecast data because Open-Meteo is "
                        "temporarily rate-limiting requests."
                    )
                    continue
            raise

        # Open-Meteo returns a dict for 1 point, or a list of dicts for >1 points
        if isinstance(payload, dict):
            parsed_list = [_parse_open_meteo_hourly(payload)]
        elif isinstance(payload, list):
            parsed_list = [_parse_open_meteo_hourly(item) for item in payload]
        else:
            raise RoutingServiceError(
                "Unexpected response format from weather service.",
                status_code=502,
            )

        if len(parsed_list) != len(chunk):
            raise RoutingServiceError(
                "Weather service response count did not match requested locations.",
                status_code=502,
            )

        for bucket, parsed_map in zip(chunk, parsed_list):
            bucket_maps[bucket] = parsed_map
            cache.set(
                _weather_cache_key(bucket, start_date, end_date),
                parsed_map,
                timeout=WEATHER_CACHE_TTL_SECONDS,
            )
            cache.set(
                _weather_fallback_cache_key(bucket),
                parsed_map,
                timeout=WEATHER_FALLBACK_CACHE_TTL_SECONDS,
            )

    return WeatherBatchResult(
        [bucket_maps[bucket] for bucket in point_buckets],
        weather_notice=weather_notice,
    )


def analyze_routes(
    origin_query: str,
    destination_query: str,
    departure_dt: datetime,
    load_weight_lbs: float,
    interval_miles: int,
) -> dict[str, Any]:
    """Full end-to-end route, checkpoint weather, risk ranking, and 0-48h heatmap analysis."""
    departure_utc = departure_dt.astimezone(timezone.utc)
    origin = geocode_location(origin_query)
    destination = geocode_location(destination_query)

    if haversine_miles(origin.lat, origin.lon, destination.lat, destination.lon) < 1.0:
        raise RoutingValidationError(
            "Origin and destination resolve to the same or near-identical location "
            "(< 1 mile apart). Please enter distinct locations."
        )

    raw_routes = fetch_three_routes(origin, destination)

    # Sample checkpoints for each route
    all_coords: list[tuple[float, float]] = []
    route_cp_offsets: list[tuple[int, int]] = []
    max_eta_dt = departure_utc + timedelta(hours=48)

    for route in raw_routes:
        cps = sample_route_checkpoints(
            geometry_lat_lon=route["geometry"],
            total_distance_miles=route["distance_miles"],
            total_duration_minutes=route["duration_minutes"],
            interval_miles=interval_miles,
            departure_dt=departure_utc,
        )
        start_idx = len(all_coords)
        for cp in cps:
            all_coords.append((cp["lat"], cp["lon"]))
            if cp["eta_dt"] > max_eta_dt:
                max_eta_dt = cp["eta_dt"]
        route["checkpoints"] = cps
        route_cp_offsets.append((start_idx, len(all_coords)))

    # Fetch weather for all checkpoints in batched Open-Meteo calls
    weather_maps = fetch_hourly_weather_batch(all_coords, departure_utc, max_eta_dt)
    weather_notice = getattr(weather_maps, "weather_notice", None)

    # Evaluate each checkpoint at its ETA and build route summaries
    for r_idx, route in enumerate(raw_routes):
        start_idx, end_idx = route_cp_offsets[r_idx]
        cps = route["checkpoints"]
        cp_weather_maps = weather_maps[start_idx:end_idx]

        mile_markers = [cp["mile_marker"] for cp in cps]
        segments = compute_segment_miles(mile_markers, route["distance_miles"])

        agg_inputs: list[tuple[float, str]] = []
        for cp, seg_miles, w_map in zip(cps, segments, cp_weather_maps):
            wind_mph, rain_in_hr, snow_in_hr = _lookup_hour_weather(w_map, cp["eta_dt"])
            assessment = evaluate_checkpoint_risk(
                wind_mph=wind_mph,
                rain_in_hr=rain_in_hr,
                snow_in_hr=snow_in_hr,
                load_weight_lbs=load_weight_lbs,
            )
            cp["segment_miles"] = round(seg_miles, 2)
            cp["wind_mph"] = wind_mph
            cp["rain_in_hr"] = rain_in_hr
            cp["snow_in_hr"] = snow_in_hr
            cp["risk_level"] = assessment.risk_level
            cp["risk_score"] = assessment.risk_score
            cp["wind_risk"] = assessment.wind_risk
            cp["rain_risk"] = assessment.rain_risk
            cp["snow_risk"] = assessment.snow_risk
            cp["risk_drivers"] = assessment.risk_drivers
            cp["load_rule_triggered"] = assessment.load_rule_triggered
            # Remove internal datetime object before JSON serialization
            cp.pop("eta_dt", None)
            agg_inputs.append((seg_miles, assessment.risk_level))

        summary = aggregate_route_risk(agg_inputs)
        route["summary"] = {
            "no_travel_miles": summary.no_travel_miles,
            "severe_miles": summary.severe_miles,
            "high_miles": summary.high_miles,
            "moderate_miles": summary.moderate_miles,
            "low_miles": summary.low_miles,
            "avg_risk_score": summary.avg_risk_score,
            "max_risk_level": summary.max_risk_level,
        }

    ranked_routes, recommended_id, recommendation_reason = rank_routes_and_explain(
        raw_routes
    )

    # Pre-index 0..48h corridor heatmap slices (in-memory on client for smooth slider)
    heatmap_slices: list[dict[str, Any]] = []
    # Deduplicate nearby coordinates across routes for cleaner heatmap rendering
    dedup_indices: list[int] = []
    seen_grid: set[tuple[float, float]] = set()
    for idx, (lat, lon) in enumerate(all_coords):
        key = (round(lat, 2), round(lon, 2))
        if key not in seen_grid:
            seen_grid.add(key)
            dedup_indices.append(idx)

    for hour_offset in range(49):
        slice_dt = departure_utc + timedelta(hours=hour_offset)
        points_data: list[dict[str, Any]] = []
        for idx in dedup_indices:
            lat, lon = all_coords[idx]
            w_mph, r_in, s_in = _lookup_hour_weather(weather_maps[idx], slice_dt)
            assessment = evaluate_checkpoint_risk(
                wind_mph=w_mph,
                rain_in_hr=r_in,
                snow_in_hr=s_in,
                load_weight_lbs=load_weight_lbs,
            )
            points_data.append(
                {
                    "lat": lat,
                    "lon": lon,
                    "risk_score": assessment.risk_score,
                    "risk_level": assessment.risk_level,
                    "wind_mph": w_mph,
                    "rain_in_hr": r_in,
                    "snow_in_hr": s_in,
                }
            )
        heatmap_slices.append(
            {
                "hour_offset": hour_offset,
                "timestamp": slice_dt.isoformat(),
                "points": points_data,
            }
        )

    return {
        "origin": {"label": origin.label, "lat": origin.lat, "lon": origin.lon},
        "destination": {
            "label": destination.label,
            "lat": destination.lat,
            "lon": destination.lon,
        },
        "departure_time": departure_utc.isoformat(),
        "load_weight_lbs": load_weight_lbs,
        "checkpoint_interval_miles": interval_miles,
        "recommended_route_id": recommended_id,
        "recommendation_reason": recommendation_reason,
        "ranking_policy": (
            "Routes are ranked by: (1) fewest No Travel miles, (2) fewest Severe miles, "
            "(3) fewest High miles, (4) lowest distance-weighted average risk score, "
            "(5) shortest travel time."
        ),
        "routes": ranked_routes,
        "heatmap_slices": heatmap_slices,
        "weather_notice": weather_notice,
    }
