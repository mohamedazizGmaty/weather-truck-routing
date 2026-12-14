# Weather-Aware Truck Routing (React + Django)

A full-stack **Weather-Aware Truck Routing** application that evaluates **3 distinct driving corridors** between an origin and destination using hourly weather forecasts interpolated to each checkpoint's ETA, truck load-weight wind overrides, and an interactive **0–48 hour corridor risk heatmap**.

---

## Architecture

### Backend (`backend/` — Django + Django REST Framework)
- `routing_risk/rules.py`: Pure, side-effect-free domain logic for unit conversions, wind/rain/snow risk classification, load-weight wind overrides, midpoint Voronoi segment mile attribution, route risk aggregation, and deterministic route ranking.
- `routing_risk/geo_weather.py`: Keyless geocoding (Open-Meteo Geocoding with Nominatim fallback), 3-route retrieval via OSRM (with automatic perpendicular waypoint detour synthesis if fewer than 3 distinct routes are returned), polyline distance & ETA interpolation, and batched Open-Meteo hourly weather queries pre-indexed across `0..48h`.
- `routing_risk/serializers.py` & `routing_risk/views.py`: `POST /api/routes/analyze/` and `GET /api/health/` endpoints with strict input validation and structured error responses.
- `routing_risk/tests.py`: Unit tests covering all threshold boundaries, load-weight overrides, ETA hour lookup, checkpoint sampling, ranking tie-breakers, and API endpoint validation/success paths.

### Frontend (`frontend/` — React + TypeScript + Tailwind CSS + Leaflet)
- `src/components/RouteForm.tsx`: Inputs for origin, destination, departure date/time, load weight (`lb`), and checkpoint interval (`10`, `25`, `50` miles), plus quick corridor & weight presets.
- `src/components/RecommendationPanel.tsx`: Displays the recommended route, human-readable `recommendation_reason`, ranking policy, and clickable 3-route comparison cards.
- `src/components/RouteMap.tsx`: Renders all 3 routes simultaneously (distinguishing Selected, Recommended, and Alternative corridors), color-coded checkpoints with detailed popups, and a custom HTML5 `<canvas>` `CorridorHeatmapOverlay` for smooth 60fps rendering.
- `src/components/ForecastSlider.tsx`: `0h–48h` forecast offset slider with Play/Pause animation and `-1h`/`+1h` controls, updating the map heatmap purely in memory without firing network requests.

---

## Risk & Recommendation Rules

### Severity Levels
1. `Low` (`1`)
2. `Moderate` (`2`)
3. `High` (`3`)
4. `Severe` (`4`)
5. `No Travel` (`5`)

### Base Weather Thresholds
- **Wind (`mph`)**: `< 25` Low · `25–34` Moderate · `35–44` High · `45–54` Severe · `>= 55` No Travel
- **Rain (`in/hr`)**: `< 0.10` Low · `0.10–0.25` Moderate · `0.25–0.50` High · `0.50–1.00` Severe · `> 1.00` No Travel
- **Snow (`in/hr`)**: `< 0.5` Low · `0.5–1.0` Moderate · `1.0–2.0` High · `2.0–3.0` Severe · `> 3.0` No Travel

### Load Weight Wind Overrides
- `wind >= 55 mph` → `No Travel` for any load weight
- `45 <= wind <= 54 mph` AND `load_weight_lbs > 30,000` → `No Travel`
- `35 <= wind <= 44 mph` AND `load_weight_lbs > 40,000` → `Severe`

### Route Recommendation Precedence
Routes are ranked in this exact order so a `No Travel` route is never recommended ahead of a `Severe` route:
1. Fewest **No Travel** miles
2. Fewest **Severe** miles
3. Fewest **High** miles
4. Lowest distance-weighted **average risk score**
5. Shortest **travel time**

---

## Local Development Setup

### 1. Backend (Django)
```powershell
cd backend
.\.venv\Scripts\python.exe -m pip install -r requirements.txt
.\.venv\Scripts\python.exe manage.py test routing_risk
.\.venv\Scripts\python.exe manage.py runserver 8000
```

### 2. Frontend (React + Vite)
```powershell
cd frontend
npm install
npm run dev
```

Open `http://localhost:5173` in your browser.

---

## API Contract (`POST /api/routes/analyze/`)

Request JSON:
```json
{
  "origin": "Chicago, IL",
  "destination": "Omaha, NE",
  "departure_time": "2026-12-14T14:00:00Z",
  "load_weight_lbs": 38000,
  "checkpoint_interval_miles": 25
}
```

Response includes `origin`, `destination`, `recommended_route_id`, `recommendation_reason`, `ranking_policy`, `routes` (3 ranked route objects with `geometry`, `checkpoints`, and `summary`), and `heatmap_slices` (`0..48h` pre-indexed corridor points).
