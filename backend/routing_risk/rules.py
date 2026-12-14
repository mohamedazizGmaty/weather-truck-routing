"""Pure domain rules for weather-aware truck routing risk assessment."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Iterable, Sequence

SEVERITY_LEVELS: tuple[str, ...] = (
    "Low",
    "Moderate",
    "High",
    "Severe",
    "No Travel",
)

SEVERITY_WEIGHTS: dict[str, int] = {
    "Low": 1,
    "Moderate": 2,
    "High": 3,
    "Severe": 4,
    "No Travel": 5,
}

WEIGHT_TO_SEVERITY: dict[int, str] = {v: k for k, v in SEVERITY_WEIGHTS.items()}

MM_PER_INCH = 25.4
CM_PER_INCH = 2.54
KMH_PER_MPH = 1.609344
MPH_PER_MS = 2.2369362920544


def kmh_to_mph(kmh: float) -> float:
    """Convert wind speed from km/h to mph."""
    return max(0.0, kmh) / KMH_PER_MPH


def ms_to_mph(ms: float) -> float:
    """Convert wind speed from m/s to mph."""
    return max(0.0, ms) * MPH_PER_MS


def mm_to_inches(mm: float) -> float:
    """Convert precipitation from mm to inches."""
    return max(0.0, mm) / MM_PER_INCH


def cm_to_inches(cm: float) -> float:
    """Convert snowfall depth from cm to inches."""
    return max(0.0, cm) / CM_PER_INCH


def classify_base_wind(wind_mph: float) -> str:
    """Classify base wind risk without load-weight overrides.

    Thresholds:
      < 25 mph       -> Low
      25-34 mph      -> Moderate
      35-44 mph      -> High
      45-54 mph      -> Severe
      >= 55 mph      -> No Travel
    """
    if wind_mph < 25.0:
        return "Low"
    if wind_mph < 35.0:
        return "Moderate"
    if wind_mph < 45.0:
        return "High"
    if wind_mph < 55.0:
        return "Severe"
    return "No Travel"


def classify_wind_with_load(
    wind_mph: float, load_weight_lbs: float
) -> tuple[str, str | None]:
    """Classify wind risk applying truck load-weight override rules.

    Override rules:
      - wind >= 55 mph -> No Travel for any load weight
      - 45 <= wind <= 54 (i.e. < 55) mph AND load_weight_lbs > 30000 -> No Travel
      - 35 <= wind <= 44 (i.e. < 45) mph AND load_weight_lbs > 40000 -> Severe
    """
    base = classify_base_wind(wind_mph)
    if wind_mph >= 55.0:
        return "No Travel", None
    if 45.0 <= wind_mph < 55.0 and load_weight_lbs > 30000.0:
        return (
            "No Travel",
            "Wind 45–54 mph with load > 30,000 lb: upgraded Severe to No Travel",
        )
    if 35.0 <= wind_mph < 45.0 and load_weight_lbs > 40000.0:
        return (
            "Severe",
            "Wind 35–44 mph with load > 40,000 lb: upgraded High to Severe",
        )
    return base, None


def classify_rain(rain_in_hr: float) -> str:
    """Classify rain intensity (in/hr).

    Thresholds:
      < 0.10         -> Low
      0.10-0.25 incl -> Moderate
      0.25-0.50 incl -> High
      0.50-1.00 incl -> Severe
      > 1.00         -> No Travel
    """
    if rain_in_hr < 0.10:
        return "Low"
    if rain_in_hr <= 0.25:
        return "Moderate"
    if rain_in_hr <= 0.50:
        return "High"
    if rain_in_hr <= 1.00:
        return "Severe"
    return "No Travel"


def classify_snow(snow_in_hr: float) -> str:
    """Classify snow intensity (in/hr).

    Thresholds:
      < 0.5          -> Low
      0.5-1.0 incl   -> Moderate
      1.0-2.0 incl   -> High
      2.0-3.0 incl   -> Severe
      > 3.0          -> No Travel
    """
    if snow_in_hr < 0.5:
        return "Low"
    if snow_in_hr <= 1.0:
        return "Moderate"
    if snow_in_hr <= 2.0:
        return "High"
    if snow_in_hr <= 3.0:
        return "Severe"
    return "No Travel"


@dataclass(frozen=True)
class CheckpointRiskAssessment:
    """Risk evaluation result for a single checkpoint."""

    risk_level: str
    risk_score: int
    wind_risk: str
    rain_risk: str
    snow_risk: str
    risk_drivers: list[str]
    load_rule_triggered: str | None


def evaluate_checkpoint_risk(
    wind_mph: float,
    rain_in_hr: float,
    snow_in_hr: float,
    load_weight_lbs: float,
) -> CheckpointRiskAssessment:
    """Evaluate wind (with load override), rain, and snow independently,
    then take the maximum severity and record all driving hazards."""
    wind_risk, load_rule = classify_wind_with_load(wind_mph, load_weight_lbs)
    rain_risk = classify_rain(rain_in_hr)
    snow_risk = classify_snow(snow_in_hr)

    candidates = {
        "wind": SEVERITY_WEIGHTS[wind_risk],
        "rain": SEVERITY_WEIGHTS[rain_risk],
        "snow": SEVERITY_WEIGHTS[snow_risk],
    }
    max_weight = max(candidates.values())
    overall_level = WEIGHT_TO_SEVERITY[max_weight]
    drivers = [name for name, weight in candidates.items() if weight == max_weight]

    return CheckpointRiskAssessment(
        risk_level=overall_level,
        risk_score=max_weight,
        wind_risk=wind_risk,
        rain_risk=rain_risk,
        snow_risk=snow_risk,
        risk_drivers=drivers,
        load_rule_triggered=load_rule,
    )


def compute_segment_miles(
    mile_markers: Sequence[float], total_miles: float
) -> list[float]:
    """Attribute corridor distance across checkpoints using midpoint Voronoi intervals
    so the sum of segment_miles equals total_miles."""
    n = len(mile_markers)
    if n == 0:
        return []
    if total_miles <= 0.0:
        return [0.0] * n
    if n == 1:
        return [round(total_miles, 4)]

    segments: list[float] = []
    for i in range(n):
        left = 0.0 if i == 0 else (mile_markers[i - 1] + mile_markers[i]) / 2.0
        right = (
            total_miles
            if i == n - 1
            else (mile_markers[i] + mile_markers[i + 1]) / 2.0
        )
        segments.append(round(max(0.0, right - left), 4))
    return segments


@dataclass(frozen=True)
class RouteRiskSummary:
    """Aggregated corridor risk metrics for a single route."""

    no_travel_miles: float
    severe_miles: float
    high_miles: float
    moderate_miles: float
    low_miles: float
    avg_risk_score: float
    max_risk_level: str


def aggregate_route_risk(
    checkpoints: Iterable[tuple[float, str]],
) -> RouteRiskSummary:
    """Aggregate checkpoint (segment_miles, risk_level) pairs into route totals."""
    no_travel = 0.0
    severe = 0.0
    high = 0.0
    moderate = 0.0
    low = 0.0
    weighted_sum = 0.0
    total_seg_miles = 0.0
    max_weight = 1
    count = 0
    raw_weight_sum = 0

    for seg_miles, level in checkpoints:
        weight = SEVERITY_WEIGHTS[level]
        count += 1
        raw_weight_sum += weight
        max_weight = max(max_weight, weight)
        total_seg_miles += seg_miles
        weighted_sum += seg_miles * weight

        if level == "No Travel":
            no_travel += seg_miles
        elif level == "Severe":
            severe += seg_miles
        elif level == "High":
            high += seg_miles
        elif level == "Moderate":
            moderate += seg_miles
        else:
            low += seg_miles

    if total_seg_miles > 0.0:
        avg_score = weighted_sum / total_seg_miles
    elif count > 0:
        avg_score = raw_weight_sum / count
    else:
        avg_score = 1.0

    return RouteRiskSummary(
        no_travel_miles=round(no_travel, 2),
        severe_miles=round(severe, 2),
        high_miles=round(high, 2),
        moderate_miles=round(moderate, 2),
        low_miles=round(low, 2),
        avg_risk_score=round(avg_score, 3),
        max_risk_level=WEIGHT_TO_SEVERITY[max_weight],
    )


def route_sort_key(route: dict) -> tuple:
    """Ranking key implementing the exact recommendation precedence:
    1. Fewest No Travel miles (never recommend a No Travel route over a Severe route)
    2. Fewest Severe miles
    3. Fewest High miles
    4. Lowest average risk score
    5. Shortest travel time (duration_minutes)
    6. Route ID for deterministic tie-breaking
    """
    summary = route["summary"]
    return (
        summary["no_travel_miles"],
        summary["severe_miles"],
        summary["high_miles"],
        summary["avg_risk_score"],
        route["duration_minutes"],
        route["id"],
    )


def rank_routes_and_explain(routes: list[dict]) -> tuple[list[dict], str, str]:
    """Rank routes in-place/copy by safety precedence and build recommendation_reason.

    Returns:
      (ranked_routes, recommended_route_id, recommendation_reason)
    """
    if not routes:
        raise ValueError("At least one route is required for ranking.")

    ranked = sorted(routes, key=route_sort_key)
    best = ranked[0]
    for idx, route in enumerate(ranked, start=1):
        route["rank"] = idx
        route["is_recommended"] = idx == 1

    reason = _build_recommendation_reason(best, ranked[1:])
    return ranked, best["id"], reason


def _build_recommendation_reason(best: dict, others: list[dict]) -> str:
    """Generate a concise human-readable explanation comparing best vs alternatives."""
    bs = best["summary"]
    best_name = best["name"]

    if not others:
        return (
            f"{best_name} is the only evaluated route "
            f"(No Travel: {bs['no_travel_miles']} mi, Severe: {bs['severe_miles']} mi, "
            f"High: {bs['high_miles']} mi, Avg Risk: {bs['avg_risk_score']:.2f})."
        )

    runner_up = others[0]
    rs = runner_up["summary"]
    runner_name = runner_up["name"]

    if bs["no_travel_miles"] < rs["no_travel_miles"]:
        deciding = (
            f"it has fewer No Travel miles ({bs['no_travel_miles']} mi vs "
            f"{rs['no_travel_miles']} mi on {runner_name})"
        )
    elif bs["severe_miles"] < rs["severe_miles"]:
        deciding = (
            f"it has fewer Severe miles ({bs['severe_miles']} mi vs "
            f"{rs['severe_miles']} mi on {runner_name})"
        )
    elif bs["high_miles"] < rs["high_miles"]:
        deciding = (
            f"both tie on No Travel ({bs['no_travel_miles']} mi) and Severe "
            f"({bs['severe_miles']} mi) miles, and {best_name} has fewer High-risk miles "
            f"({bs['high_miles']} mi vs {rs['high_miles']} mi on {runner_name})"
        )
    elif bs["avg_risk_score"] < rs["avg_risk_score"]:
        deciding = (
            f"routes tie on No Travel/Severe/High miles, and {best_name} has a lower "
            f"average risk score ({bs['avg_risk_score']:.2f} vs {rs['avg_risk_score']:.2f} "
            f"on {runner_name})"
        )
    elif best["duration_minutes"] < runner_up["duration_minutes"]:
        deciding = (
            f"routes tie on all weather risk metrics, and {best_name} has a shorter "
            f"travel time ({best['duration_minutes']:.0f} min vs "
            f"{runner_up['duration_minutes']:.0f} min on {runner_name})"
        )
    else:
        deciding = (
            f"it matches {runner_name} on risk and travel time "
            f"(Avg Risk: {bs['avg_risk_score']:.2f}, {best['duration_minutes']:.0f} min)"
        )

    return (
        f"Recommended {best_name} because {deciding}. "
        f"Summary: {bs['no_travel_miles']} mi No Travel, {bs['severe_miles']} mi Severe, "
        f"{bs['high_miles']} mi High, avg risk {bs['avg_risk_score']:.2f}, "
        f"{best['distance_miles']:.1f} mi / {best['duration_minutes']:.0f} min."
    )
