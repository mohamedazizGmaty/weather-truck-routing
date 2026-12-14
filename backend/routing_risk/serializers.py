"""DRF serializers for route analysis requests."""

from datetime import datetime, timedelta, timezone
from rest_framework import serializers

MAX_FORECAST_DAYS_AHEAD = 14
MAX_PAST_DAYS = 90


class RouteAnalyzeRequestSerializer(serializers.Serializer):
    origin = serializers.CharField(max_length=200, trim_whitespace=True)
    destination = serializers.CharField(max_length=200, trim_whitespace=True)
    departure_time = serializers.DateTimeField()
    load_weight_lbs = serializers.FloatField(min_value=0.0, max_value=200000.0)
    checkpoint_interval_miles = serializers.ChoiceField(choices=[10, 25, 50])

    def validate_origin(self, value: str) -> str:
        if not value.strip():
            raise serializers.ValidationError("Origin cannot be empty.")
        return value.strip()

    def validate_destination(self, value: str) -> str:
        if not value.strip():
            raise serializers.ValidationError("Destination cannot be empty.")
        return value.strip()

    def validate_departure_time(self, value):
        utc_dt = (
            value.replace(tzinfo=timezone.utc)
            if value.tzinfo is None
            else value.astimezone(timezone.utc)
        )
        now_utc = datetime.now(timezone.utc)
        if utc_dt > now_utc + timedelta(days=MAX_FORECAST_DAYS_AHEAD):
            raise serializers.ValidationError(
                f"Departure time must be within {MAX_FORECAST_DAYS_AHEAD} days from now "
                "to fit Open-Meteo's 16-day forecast window (including the 48h corridor heatmap)."
            )
        if utc_dt < now_utc - timedelta(days=MAX_PAST_DAYS):
            raise serializers.ValidationError(
                f"Departure time cannot be more than {MAX_PAST_DAYS} days in the past."
            )
        return utc_dt
