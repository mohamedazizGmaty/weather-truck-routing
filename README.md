# Weather-Aware Truck Routing (Spotter Labs · React + Django)

A full-stack **Weather-Aware Truck Routing** dispatch application built with **React + TypeScript + Leaflet** and **Django + Django REST Framework**. It evaluates **3 distinct driving corridors** between an origin and destination using ETA-interpolated hourly weather forecasts, truck load-weight wind overrides, deterministic safety-first route ranking, and a smooth **0–48 hour** `<canvas>` corridor risk heatmap.

---

## Live Deployment & Walkthrough Links

- **Live Web App (Vercel):** [https://weather.azizgmaty.com](https://weather.azizgmaty.com)
- **Live Backend API (Render):** [https://weather-truck-routing-kw1y.onrender.com](https://weather-truck-routing-kw1y.onrender.com)
- **Video Walkthrough (Loom):** [Watch 5–7 Minute Demo](https://www.loom.com/share/5884f2e1260a4cd5b0ab3e0c1c60e472)

---

## Architecture & Data Flow

The application is stateless—no external database is required. The React frontend sends trip parameters once per analysis, and the Django backend returns all 3 ranked routes, checkpoint evaluations, and 49 pre-indexed hourly heatmap slices (`0h–48h`) in a single response.

```mermaid
flowchart LR
    UI["React + Leaflet UI (Vercel)"] -->|"POST /api/routes/analyze/"| API["Django + DRF API (Render)"]
    API -->|"Geocode + 3 Routes"| OSRM["OSRM / Open-Meteo Geocoding + Nominatim"]
    API -->|"0.1° Bucketed Lookup + 30m/12h Cache"| Cache[("Django LocMemCache")]
    Cache -->|"Cache Miss"| CF["Cloudflare Worker Proxy"]
    CF -->|"GET /v1/forecast"| OM["Open-Meteo Hourly Forecast API"]
    API -->|"Pure Risk & Ranking"| Rules["routing_risk/rules.py"]
    API -->|"3 Routes + 0..48h Heatmap Slices"| UI
```

---

## Core Engineering Highlights

- **Guaranteed 3-Route Evaluation & Detour Synthesis:** Queries OSRM for up to 3 driving alternatives; if fewer than 3 distinct corridors are returned, `fetch_three_routes` synthesizes perpendicular midpoint waypoint detours on real roads and labels them clearly (`Waypoint Detour`).
- **Midpoint Voronoi Mile Attribution:** `compute_segment_miles` attributes each checkpoint's risk across its surrounding corridor interval so the sum of `segment_miles` equals total route distance.
- **Open-Meteo `429` Resilience & Caching:**
  - `0.1°` coordinate bucketing (`~5–7 miles`) deduplicates nearby checkpoints across all 3 routes before querying Open-Meteo.
  - **30-minute primary TTL cache** + **12-hour fallback cache** per bucketed coordinate; if Open-Meteo rate-limits (`429`) after a `Retry-After` backoff retry, cached fallback data is served with a non-blocking `weather_notice` banner (or clean `503` if no cache exists).
  - Configurable `OPEN_METEO_FORECAST_URL` routes production traffic through a Cloudflare Worker edge proxy to avoid Render's shared-IP throttling.
- **Zero-Network `<canvas>` `0–48h` Heatmap:** All 49 hourly slices (`0h–48h`) are pre-indexed in memory; `CorridorHeatmapOverlay` paints radial risk gradients on an HTML5 `<canvas>` via `requestAnimationFrame` while `StaticRoutesAndCheckpoints` stays `React.memo`-ized—delivering smooth 60fps scrubbing with **0** network calls.
- **Spotter Labs Theme & Interactive Rules Guide:** Full Dark/Light/System theme system, keyless dark-mode map tile filtering, and a 3-step animated `How Rules Work` modal explaining the scoring logic.

---

## Weather Risk & Heavy-Load Rules Specification

All domain rules live as pure, side-effect-free functions in `backend/routing_risk/rules.py`. External units (`km/h`, `mm`, `cm`) are normalized to `mph`, `in/hr`, `miles`, and `lb`.

### Base Checkpoint Weather Thresholds

| Severity Level | Weight | Wind (`mph`) | Rain (`in/hr`) | Snow (`in/hr`) |
|---|---:|---|---|---|
| **Low** | `1` | `< 25` | `< 0.10` | `< 0.5` |
| **Moderate** | `2` | `25–34` | `0.10–0.25` (inclusive) | `0.5–1.0` (inclusive) |
| **High** | `3` | `35–44` | `0.25–0.50` (inclusive) | `1.0–2.0` (inclusive) |
| **Severe** | `4` | `45–54` | `0.50–1.00` (inclusive) | `2.0–3.0` (inclusive) |
| **No Travel** | `5` | `>= 55` | `> 1.00` | `> 3.0` |

### Load-Weight Wind Overrides & Hazard Combination

| Condition | Override Result |
|---|---|
| `wind >= 55 mph` (any load) | `No Travel` |
| `45 <= wind <= 54 mph` **AND** `load_weight_lbs > 30,000` | Upgraded from `Severe` → `No Travel` |
| `35 <= wind <= 44 mph` **AND** `load_weight_lbs > 40,000` | Upgraded from `High` → `Severe` |

Each checkpoint evaluates wind (with load overrides), rain, and snow independently, assigns the **maximum severity**, and records `risk_drivers` and `load_rule_triggered`.

### Route Recommendation Precedence

Routes are ranked strictly in this order so a `No Travel` route is never recommended ahead of a `Severe` route:
1. Fewest **No Travel** miles
2. Fewest **Severe** miles
3. Fewest **High** miles
4. Lowest distance-weighted **Average Risk Score**
5. Shortest **Travel Time** (`duration_minutes`)

---

## API Reference

### Health Check
- `GET /api/health/` → `200 OK` (`{"status": "ok"}`)

### Analyze 3 Routes & 0–48h Weather
- `POST /api/routes/analyze/`

#### Example Request (`curl`)
```bash
curl -X POST https://weather-truck-routing-kw1y.onrender.com/api/routes/analyze/ \
  -H "Content-Type: application/json" \
  -d '{
    "origin": "Chicago, IL",
    "destination": "Omaha, NE",
    "departure_time": "2026-12-15T14:00:00Z",
    "load_weight_lbs": 38000,
    "checkpoint_interval_miles": 25
  }'
```

#### Sample Success Response (`200 OK`)
```json
{
  "origin": { "label": "Chicago, Illinois, US", "lat": 41.85, "lon": -87.65 },
  "destination": { "label": "Omaha, Nebraska, US", "lat": 41.2565, "lon": -95.9345 },
  "departure_time": "2026-12-15T14:00:00+00:00",
  "load_weight_lbs": 38000.0,
  "checkpoint_interval_miles": 25,
  "recommended_route_id": "route-1",
  "recommendation_reason": "Recommended Route 1 (Primary Corridor) because ...",
  "ranking_policy": "Routes are ranked by: (1) fewest No Travel miles, ...",
  "weather_notice": null,
  "routes": [
    {
      "id": "route-1",
      "name": "Route 1 (Primary Corridor)",
      "rank": 1,
      "is_recommended": true,
      "is_synthesized": false,
      "distance_miles": 472.3,
      "duration_minutes": 421.5,
      "geometry": [[41.85, -87.65], "..."],
      "summary": {
        "no_travel_miles": 0.0,
        "severe_miles": 0.0,
        "high_miles": 0.0,
        "moderate_miles": 25.0,
        "low_miles": 447.3,
        "avg_risk_score": 1.053,
        "max_risk_level": "Moderate"
      },
      "checkpoints": ["..."]
    }
  ],
  "heatmap_slices": [
    { "hour_offset": 0, "timestamp": "2026-12-15T14:00:00+00:00", "points": ["..."] }
  ]
}
```

#### Validation & Error Cases
| Status | Condition | Example Response |
|---|---|---|
| `400 Bad Request` | Empty origin/destination, invalid `checkpoint_interval_miles` (not `10`/`25`/`50`), or `departure_time` outside Open-Meteo's forecast window (`> 14` days ahead / `> 90` days past) | `{"error": "Invalid request parameters.", "details": {...}}` |
| `400 Bad Request` | Origin & destination resolve `< 1 mile` apart | `{"error": "Origin and destination resolve to the same or near-identical location (< 1 mile apart)."}` |
| `503 Service Unavailable` | Open-Meteo rate-limited (`429`) with no cached fallback available | `{"error": "Weather forecast service is temporarily rate-limited. Please retry in a few seconds."}` |
| `502 Bad Gateway` | Upstream geocoding/routing/weather outage | `{"error": "Routing service error: ..."}` |

---

## Repository Structure

```text
weather-truck-routing/
├── .env.example                       # Environment template for backend & frontend
├── .gitignore
├── README.md
├── backend/
│   ├── manage.py
│   ├── requirements.txt               # Django, DRF, CORS, gunicorn, whitenoise, etc.
│   ├── config/
│   │   ├── settings.py                # Env-driven Django & CORS configuration
│   │   └── urls.py                    # Mounts /api/ routes
│   └── routing_risk/
│       ├── rules.py                   # Pure unit conversions, thresholds, load overrides, ranking
│       ├── geo_weather.py             # Geocoding, 3-route OSRM + detours, ETA, 0.1° cache & 429 retry
│       ├── serializers.py             # Request & date-window validation
│       ├── views.py                   # /api/health/ and /api/routes/analyze/
│       ├── urls.py
│       └── tests.py                   # 22 unit & API tests
└── frontend/
    ├── index.html                     # Spotter Labs SVG favicon & pre-paint theme script
    ├── package.json
    ├── vite.config.ts
    ├── public/
    │   ├── spotter-favicon.svg        # Vector Spotter Labs tab favicon
    │   ├── logo.svg
    │   └── logo.png
    └── src/
        ├── App.tsx                    # Top command bar, dispatch rail, map workspace & modal state
        ├── index.css                  # Light/Dark Spotter CSS variables, scrollbar & modal animations
        ├── api/routingApi.ts          # Typed POST /api/routes/analyze/ client
        ├── hooks/useTheme.ts          # Persisted Light / Dark / System theme hook
        ├── types/routing.ts           # TypeScript interfaces for API contract
        ├── utils/riskStyles.ts        # Severity colors, badges & duration/date formatters
        └── components/
            ├── RouteForm.tsx          # Trip inputs, corridor & load-weight presets
            ├── RecommendationPanel.tsx# Winning route callout & clickable 3-route comparison
            ├── RouteMap.tsx           # Leaflet map, memoized routes/checkpoints & <canvas> heatmap
            ├── ForecastSlider.tsx     # 0–48h scrubber with Play/Pause & -1h/+1h controls
            ├── RulesInfoModal.tsx     # 3-step animated rules guide modal
            ├── SpotterLogo.tsx        # Brand emblem & wordmark
            └── ThemeToggle.tsx        # Light / Dark / System switcher
```

---

## Local Development Setup

### 1. Environment Variables
Copy values from `.env.example` into `backend/.env` and `frontend/.env`:
- **Backend (`backend/.env`):** `DJANGO_SECRET_KEY`, `DJANGO_DEBUG=True`, `ALLOWED_HOSTS=localhost,127.0.0.1`, `CORS_ALLOWED_ORIGINS=http://localhost:5173`, `OPEN_METEO_FORECAST_URL=https://api.open-meteo.com/v1/forecast`
- **Frontend (`frontend/.env`):** `VITE_API_BASE_URL=http://localhost:8000`

### 2. Backend (Django)
```powershell
cd backend
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe manage.py runserver 8000
```

### 3. Frontend (React + Vite)
```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173` in your browser.

---

## Testing & Verification

### Backend Unit & API Tests (22 Tests)
```powershell
.\backend\.venv\Scripts\python.exe backend\manage.py test routing_risk
```
Covers unit conversions, all wind/rain/snow boundaries, load-weight overrides, Voronoi segment attribution, recommendation tie-breakers, ETA hour lookup, checkpoint sampling, date-window validation, identical-location guard, `0.1°` coordinate deduplication, 30m/12h cache reuse, and `429` retry/fallback.

### Frontend Lint & Production Build
```powershell
cd frontend
npm run lint
npm run build
```
