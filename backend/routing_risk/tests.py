from datetime import datetime, timedelta, timezone
from unittest.mock import MagicMock, patch

from django.core.cache import cache
from django.test import SimpleTestCase
from rest_framework.test import APIClient

from routing_risk.geo_weather import (
    GeoPoint,
    RoutingServiceError,
    _lookup_hour_weather,
    fetch_hourly_weather_batch,
    sample_route_checkpoints,
)
from routing_risk.rules import (
    aggregate_route_risk,
    classify_base_wind,
    classify_rain,
    classify_snow,
    classify_wind_with_load,
    cm_to_inches,
    compute_segment_miles,
    evaluate_checkpoint_risk,
    kmh_to_mph,
    mm_to_inches,
    ms_to_mph,
    rank_routes_and_explain,
)


class UnitConversionTests(SimpleTestCase):
    def test_conversions(self):
        self.assertAlmostEqual(kmh_to_mph(16.09344), 10.0, places=4)
        self.assertAlmostEqual(ms_to_mph(10.0), 22.3694, places=3)
        self.assertAlmostEqual(mm_to_inches(25.4), 1.0, places=4)
        self.assertAlmostEqual(cm_to_inches(2.54), 1.0, places=4)
        self.assertEqual(kmh_to_mph(-5.0), 0.0)


class WindThresholdTests(SimpleTestCase):
    def test_base_wind_boundaries(self):
        self.assertEqual(classify_base_wind(0.0), "Low")
        self.assertEqual(classify_base_wind(24.99), "Low")
        self.assertEqual(classify_base_wind(25.0), "Moderate")
        self.assertEqual(classify_base_wind(34.0), "Moderate")
        self.assertEqual(classify_base_wind(34.99), "Moderate")
        self.assertEqual(classify_base_wind(35.0), "High")
        self.assertEqual(classify_base_wind(44.0), "High")
        self.assertEqual(classify_base_wind(44.99), "High")
        self.assertEqual(classify_base_wind(45.0), "Severe")
        self.assertEqual(classify_base_wind(54.0), "Severe")
        self.assertEqual(classify_base_wind(54.99), "Severe")
        self.assertEqual(classify_base_wind(55.0), "No Travel")
        self.assertEqual(classify_base_wind(80.0), "No Travel")

    def test_load_weight_overrides(self):
        # >= 55 mph is No Travel regardless of load weight
        level, rule = classify_wind_with_load(55.0, 10000.0)
        self.assertEqual(level, "No Travel")
        self.assertIsNone(rule)

        # 45-54 mph with <= 30,000 lb stays Severe
        level, rule = classify_wind_with_load(45.0, 30000.0)
        self.assertEqual(level, "Severe")
        self.assertIsNone(rule)

        # 45-54 mph with > 30,000 lb upgrades to No Travel
        level, rule = classify_wind_with_load(45.0, 30001.0)
        self.assertEqual(level, "No Travel")
        self.assertIsNotNone(rule)

        level, rule = classify_wind_with_load(54.0, 45000.0)
        self.assertEqual(level, "No Travel")
        self.assertIsNotNone(rule)

        # 35-44 mph with <= 40,000 lb stays High
        level, rule = classify_wind_with_load(35.0, 40000.0)
        self.assertEqual(level, "High")
        self.assertIsNone(rule)

        # 35-44 mph with > 40,000 lb upgrades to Severe
        level, rule = classify_wind_with_load(35.0, 40001.0)
        self.assertEqual(level, "Severe")
        self.assertIsNotNone(rule)

        level, rule = classify_wind_with_load(44.0, 50000.0)
        self.assertEqual(level, "Severe")
        self.assertIsNotNone(rule)


class RainAndSnowThresholdTests(SimpleTestCase):
    def test_rain_boundaries(self):
        self.assertEqual(classify_rain(0.0), "Low")
        self.assertEqual(classify_rain(0.099), "Low")
        self.assertEqual(classify_rain(0.10), "Moderate")
        self.assertEqual(classify_rain(0.25), "Moderate")
        self.assertEqual(classify_rain(0.251), "High")
        self.assertEqual(classify_rain(0.50), "High")
        self.assertEqual(classify_rain(0.501), "Severe")
        self.assertEqual(classify_rain(1.00), "Severe")
        self.assertEqual(classify_rain(1.001), "No Travel")

    def test_snow_boundaries(self):
        self.assertEqual(classify_snow(0.0), "Low")
        self.assertEqual(classify_snow(0.499), "Low")
        self.assertEqual(classify_snow(0.5), "Moderate")
        self.assertEqual(classify_snow(1.0), "Moderate")
        self.assertEqual(classify_snow(1.01), "High")
        self.assertEqual(classify_snow(2.0), "High")
        self.assertEqual(classify_snow(2.01), "Severe")
        self.assertEqual(classify_snow(3.0), "Severe")
        self.assertEqual(classify_snow(3.01), "No Travel")


class CheckpointAndAggregationTests(SimpleTestCase):
    def test_combine_hazards_takes_maximum(self):
        res = evaluate_checkpoint_risk(
            wind_mph=40.0,
            rain_in_hr=0.60,
            snow_in_hr=0.0,
            load_weight_lbs=25000.0,
        )
        self.assertEqual(res.wind_risk, "High")
        self.assertEqual(res.rain_risk, "Severe")
        self.assertEqual(res.snow_risk, "Low")
        self.assertEqual(res.risk_level, "Severe")
        self.assertEqual(res.risk_score, 4)
        self.assertEqual(res.risk_drivers, ["rain"])
        self.assertIsNone(res.load_rule_triggered)

    def test_combine_hazards_with_load_override_driver(self):
        res = evaluate_checkpoint_risk(
            wind_mph=38.0,
            rain_in_hr=0.05,
            snow_in_hr=0.0,
            load_weight_lbs=42000.0,
        )
        self.assertEqual(res.risk_level, "Severe")
        self.assertEqual(res.risk_drivers, ["wind"])
        self.assertIsNotNone(res.load_rule_triggered)

    def test_segment_miles_sum_to_total(self):
        segments = compute_segment_miles([0.0, 25.0, 50.0, 75.0, 90.0], 90.0)
        self.assertAlmostEqual(sum(segments), 90.0, places=3)
        self.assertEqual(segments, [12.5, 25.0, 25.0, 20.0, 7.5])

    def test_aggregate_route_risk(self):
        summary = aggregate_route_risk(
            [
                (25.0, "Low"),
                (25.0, "High"),
                (25.0, "Severe"),
                (25.0, "No Travel"),
            ]
        )
        self.assertEqual(summary.no_travel_miles, 25.0)
        self.assertEqual(summary.severe_miles, 25.0)
        self.assertEqual(summary.high_miles, 25.0)
        self.assertEqual(summary.avg_risk_score, 3.25)
        self.assertEqual(summary.max_risk_level, "No Travel")


class RouteRankingTests(SimpleTestCase):
    def _make_route(
        self,
        route_id: str,
        name: str,
        no_travel: float,
        severe: float,
        high: float,
        avg_risk: float,
        duration: float,
    ) -> dict:
        return {
            "id": route_id,
            "name": name,
            "distance_miles": 100.0,
            "duration_minutes": duration,
            "summary": {
                "no_travel_miles": no_travel,
                "severe_miles": severe,
                "high_miles": high,
                "avg_risk_score": avg_risk,
            },
        }

    def test_never_recommends_no_travel_over_severe(self):
        r_no_travel = self._make_route("r1", "Route 1", 10.0, 0.0, 0.0, 1.4, 80.0)
        r_severe = self._make_route("r2", "Route 2", 0.0, 30.0, 10.0, 2.5, 110.0)
        ranked, best_id, reason = rank_routes_and_explain([r_no_travel, r_severe])
        self.assertEqual(best_id, "r2")
        self.assertEqual(ranked[0]["rank"], 1)
        self.assertTrue(ranked[0]["is_recommended"])
        self.assertIn("No Travel", reason)

    def test_tie_breakers_in_exact_order(self):
        # Tie on No Travel & Severe -> fewest High wins
        r1 = self._make_route("r1", "Route 1", 0.0, 10.0, 25.0, 2.0, 90.0)
        r2 = self._make_route("r2", "Route 2", 0.0, 10.0, 10.0, 2.4, 120.0)
        _, best_id, _ = rank_routes_and_explain([r1, r2])
        self.assertEqual(best_id, "r2")

        # Tie on No Travel, Severe, High -> lowest avg risk wins
        r3 = self._make_route("r3", "Route 3", 0.0, 10.0, 10.0, 2.1, 130.0)
        r4 = self._make_route("r4", "Route 4", 0.0, 10.0, 10.0, 1.9, 140.0)
        _, best_id, _ = rank_routes_and_explain([r3, r4])
        self.assertEqual(best_id, "r4")

        # Tie on all risk metrics -> shortest travel time wins
        r5 = self._make_route("r5", "Route 5", 0.0, 0.0, 0.0, 1.2, 115.0)
        r6 = self._make_route("r6", "Route 6", 0.0, 0.0, 0.0, 1.2, 105.0)
        _, best_id, reason = rank_routes_and_explain([r5, r6])
        self.assertEqual(best_id, "r6")
        self.assertIn("shorter travel time", reason)


class GeoWeatherAndEndpointTests(SimpleTestCase):
    def test_eta_hour_lookup_rounds_to_nearest_hour(self):
        h10 = datetime(2026, 12, 14, 10, 0, tzinfo=timezone.utc)
        h11 = datetime(2026, 12, 14, 11, 0, tzinfo=timezone.utc)
        hourly = {
            h10: (15.0, 0.0, 0.0),
            h11: (40.0, 0.2, 0.0),
        }
        # 10:20 -> rounds to 10:00
        self.assertEqual(
            _lookup_hour_weather(hourly, datetime(2026, 12, 14, 10, 20, tzinfo=timezone.utc)),
            (15.0, 0.0, 0.0),
        )
        # 10:45 -> rounds to 11:00
        self.assertEqual(
            _lookup_hour_weather(hourly, datetime(2026, 12, 14, 10, 45, tzinfo=timezone.utc)),
            (40.0, 0.2, 0.0),
        )

    def test_checkpoint_sampling_intervals(self):
        dep = datetime(2026, 12, 14, 12, 0, tzinfo=timezone.utc)
        geom = [[41.8781, -87.6298], [41.5, -88.5], [41.2, -89.5]]
        cps = sample_route_checkpoints(
            geometry_lat_lon=geom,
            total_distance_miles=100.0,
            total_duration_minutes=120.0,
            interval_miles=25,
            departure_dt=dep,
        )
        miles = [cp["mile_marker"] for cp in cps]
        self.assertEqual(miles, [0.0, 25.0, 50.0, 75.0, 100.0])
        self.assertEqual(cps[2]["hours_from_departure"], 1.0)

    def test_analyze_endpoint_validation_error(self):
        client = APIClient()
        resp = client.post(
            "/api/routes/analyze/",
            {
                "origin": "",
                "destination": "Denver, CO",
                "departure_time": "2026-12-14T12:00:00Z",
                "load_weight_lbs": 35000,
                "checkpoint_interval_miles": 15,
            },
            format="json",
        )
        self.assertEqual(resp.status_code, 400)

    def test_analyze_endpoint_rejects_out_of_range_departure_dates(self):
        client = APIClient()
        too_far = (datetime.now(timezone.utc) + timedelta(days=20)).isoformat()
        resp_future = client.post(
            "/api/routes/analyze/",
            {
                "origin": "Chicago, IL",
                "destination": "Omaha, NE",
                "departure_time": too_far,
                "load_weight_lbs": 35000,
                "checkpoint_interval_miles": 25,
            },
            format="json",
        )
        self.assertEqual(resp_future.status_code, 400)
        self.assertIn("departure_time", resp_future.json()["details"])

        too_old = (datetime.now(timezone.utc) - timedelta(days=100)).isoformat()
        resp_past = client.post(
            "/api/routes/analyze/",
            {
                "origin": "Chicago, IL",
                "destination": "Omaha, NE",
                "departure_time": too_old,
                "load_weight_lbs": 35000,
                "checkpoint_interval_miles": 25,
            },
            format="json",
        )
        self.assertEqual(resp_past.status_code, 400)
        self.assertIn("departure_time", resp_past.json()["details"])

    @patch("routing_risk.geo_weather.geocode_location")
    def test_analyze_endpoint_rejects_identical_origin_and_destination(
        self, mock_geocode
    ):
        mock_geocode.side_effect = [
            GeoPoint(41.8781, -87.6298, "Chicago, IL, US"),
            GeoPoint(41.8785, -87.6301, "Chicago, IL, US"),
        ]
        client = APIClient()
        resp = client.post(
            "/api/routes/analyze/",
            {
                "origin": "Chicago, IL",
                "destination": "Chicago, IL",
                "departure_time": datetime.now(timezone.utc).isoformat(),
                "load_weight_lbs": 35000,
                "checkpoint_interval_miles": 25,
            },
            format="json",
        )
        self.assertEqual(resp.status_code, 400)
        self.assertIn("identical", resp.json()["error"])

    @patch("routing_risk.geo_weather.fetch_hourly_weather_batch")
    @patch("routing_risk.geo_weather.fetch_three_routes")
    @patch("routing_risk.geo_weather.geocode_location")
    def test_analyze_endpoint_success(
        self, mock_geocode, mock_routes, mock_weather
    ):
        mock_geocode.side_effect = [
            GeoPoint(41.8781, -87.6298, "Chicago, IL, US"),
            GeoPoint(41.2565, -95.9345, "Omaha, NE, US"),
        ]
        mock_routes.return_value = [
            {
                "id": "route-1",
                "name": "Route 1 (Primary Corridor)",
                "is_synthesized": False,
                "distance_miles": 50.0,
                "duration_minutes": 60.0,
                "geometry": [[41.8781, -87.6298], [41.5, -91.0], [41.2565, -95.9345]],
            },
            {
                "id": "route-2",
                "name": "Route 2 (Northern/Left Detour)",
                "is_synthesized": True,
                "distance_miles": 55.0,
                "duration_minutes": 70.0,
                "geometry": [[41.8781, -87.6298], [42.0, -91.0], [41.2565, -95.9345]],
            },
            {
                "id": "route-3",
                "name": "Route 3 (Southern/Right Detour)",
                "is_synthesized": True,
                "distance_miles": 60.0,
                "duration_minutes": 75.0,
                "geometry": [[41.8781, -87.6298], [41.0, -91.0], [41.2565, -95.9345]],
            },
        ]

        dep = datetime(2026, 12, 14, 12, 0, tzinfo=timezone.utc)
        calm_map = {dep: (10.0, 0.0, 0.0)}
        windy_map = {dep: (48.0, 0.0, 0.0)}  # 48 mph + 35000 lb -> No Travel

        def fake_weather(points, start_dt, end_dt):
            # First 3 checkpoints belong to route-1 (make them windy/No Travel)
            return [windy_map if i < 3 else calm_map for i in range(len(points))]

        mock_weather.side_effect = fake_weather

        client = APIClient()
        resp = client.post(
            "/api/routes/analyze/",
            {
                "origin": "Chicago, IL",
                "destination": "Omaha, NE",
                "departure_time": "2026-12-14T12:00:00Z",
                "load_weight_lbs": 35000,
                "checkpoint_interval_miles": 25,
            },
            format="json",
        )
        self.assertEqual(resp.status_code, 200)
        body = resp.json()
        self.assertEqual(len(body["routes"]), 3)
        self.assertEqual(len(body["heatmap_slices"]), 49)
        # Route 1 has No Travel miles, so Route 2 (shorter of the two calm routes) wins
        self.assertEqual(body["recommended_route_id"], "route-2")
        self.assertIn("No Travel", body["recommendation_reason"])


class WeatherBatchOptimizationTests(SimpleTestCase):
    def setUp(self):
        cache.clear()

    def _mock_om_response(self, status_code=200, payload=None, headers=None):
        resp = MagicMock()
        resp.status_code = status_code
        resp.ok = 200 <= status_code < 300
        resp.headers = headers or {}
        resp.json.return_value = payload
        return resp

    @patch("routing_risk.geo_weather.requests.get")
    def test_coordinate_bucketing_deduplicates_and_caches(self, mock_get):
        dep = datetime(2026, 12, 14, 12, 0, tzinfo=timezone.utc)
        end = dep + timedelta(hours=24)

        # 3 points bucket to (41.9, -87.6), 1 point buckets to (41.3, -95.9)
        points = [
            (41.8781, -87.6298),
            (41.8910, -87.6120),
            (41.9100, -87.5900),
            (41.2565, -95.9345),
        ]
        om_payload = [
            {
                "hourly": {
                    "time": ["2026-12-14T12:00"],
                    "wind_speed_10m": [16.09344],
                    "rain": [0.0],
                    "snowfall": [0.0],
                }
            },
            {
                "hourly": {
                    "time": ["2026-12-14T12:00"],
                    "wind_speed_10m": [32.18688],
                    "rain": [0.0],
                    "snowfall": [0.0],
                }
            },
        ]
        mock_get.return_value = self._mock_om_response(200, om_payload)

        first = fetch_hourly_weather_batch(points, dep, end)
        self.assertEqual(len(first), 4)
        self.assertEqual(mock_get.call_count, 1)

        sent_params = mock_get.call_args.kwargs["params"]
        self.assertEqual(sent_params["latitude"], "41.9,41.3")
        self.assertEqual(sent_params["longitude"], "-87.6,-95.9")
        self.assertEqual(first[0][dep][0], 10.0)
        self.assertEqual(first[2][dep][0], 10.0)
        self.assertEqual(first[3][dep][0], 20.0)

        # Second call with nearby coordinates in same buckets reuses cache (0 HTTP calls)
        second = fetch_hourly_weather_batch([(41.88, -87.62), (41.26, -95.94)], dep, end)
        self.assertEqual(mock_get.call_count, 1)
        self.assertEqual(second[0][dep][0], 10.0)
        self.assertEqual(second[1][dep][0], 20.0)

    @patch("routing_risk.geo_weather.time.sleep")
    @patch("routing_risk.geo_weather.requests.get")
    def test_429_retries_once_then_succeeds(self, mock_get, mock_sleep):
        dep = datetime(2026, 12, 14, 12, 0, tzinfo=timezone.utc)
        end = dep + timedelta(hours=12)

        rate_limited = self._mock_om_response(429, headers={"Retry-After": "1"})
        ok_resp = self._mock_om_response(
            200,
            {
                "hourly": {
                    "time": ["2026-12-14T12:00"],
                    "wind_speed_10m": [16.09344],
                    "rain": [0.0],
                    "snowfall": [0.0],
                }
            },
        )
        mock_get.side_effect = [rate_limited, ok_resp]

        res = fetch_hourly_weather_batch([(40.0, -90.0)], dep, end)
        self.assertEqual(mock_get.call_count, 2)
        mock_sleep.assert_called_once_with(1.0)
        self.assertEqual(res[0][dep][0], 10.0)

    @patch("routing_risk.geo_weather.time.sleep")
    @patch("routing_risk.geo_weather.requests.get")
    def test_persistent_429_raises_clean_503_without_raw_url(self, mock_get, mock_sleep):
        dep = datetime(2026, 12, 14, 12, 0, tzinfo=timezone.utc)
        end = dep + timedelta(hours=12)
        mock_get.return_value = self._mock_om_response(429)

        with self.assertRaises(RoutingServiceError) as ctx:
            fetch_hourly_weather_batch([(40.0, -90.0)], dep, end)

        self.assertEqual(ctx.exception.status_code, 503)
        self.assertNotIn("api.open-meteo.com", str(ctx.exception))
        self.assertEqual(mock_get.call_count, 2)
        mock_sleep.assert_called_once()

    @patch("routing_risk.geo_weather.time.sleep")
    @patch("routing_risk.geo_weather.requests.get")
    def test_persistent_429_uses_fallback_cache_with_notice(self, mock_get, mock_sleep):
        dep = datetime(2026, 12, 14, 12, 0, tzinfo=timezone.utc)
        end1 = dep + timedelta(hours=12)
        end2 = dep + timedelta(hours=48)

        ok_resp = self._mock_om_response(
            200,
            {
                "hourly": {
                    "time": ["2026-12-14T12:00"],
                    "wind_speed_10m": [24.14016],  # 15 mph
                    "rain": [0.0],
                    "snowfall": [0.0],
                }
            },
        )
        rate_limited = self._mock_om_response(429)
        mock_get.side_effect = [ok_resp, rate_limited, rate_limited]

        # First call populates both 30m primary cache (for end1) and 12h fallback cache
        initial = fetch_hourly_weather_batch([(40.0, -90.0)], dep, end1)
        self.assertIsNone(initial.weather_notice)
        self.assertEqual(initial[0][dep][0], 15.0)

        # Different date range misses 30m primary cache, hits 429, and falls back to 12h cache
        fallback_res = fetch_hourly_weather_batch([(40.0, -90.0)], dep, end2)
        self.assertIsNotNone(fallback_res.weather_notice)
        self.assertIn("rate-limiting", fallback_res.weather_notice)
        self.assertEqual(fallback_res[0][dep][0], 15.0)
        mock_sleep.assert_called_once()

    @patch("routing_risk.views.analyze_routes")
    def test_endpoint_returns_503_on_rate_limit_error(self, mock_analyze):
        mock_analyze.side_effect = RoutingServiceError(
            "Weather forecast service is temporarily rate-limited.",
            status_code=503,
        )
        client = APIClient()
        resp = client.post(
            "/api/routes/analyze/",
            {
                "origin": "Chicago, IL",
                "destination": "Omaha, NE",
                "departure_time": datetime.now(timezone.utc).isoformat(),
                "load_weight_lbs": 35000,
                "checkpoint_interval_miles": 25,
            },
            format="json",
        )
        self.assertEqual(resp.status_code, 503)
        self.assertIn("rate-limited", resp.json()["error"])
