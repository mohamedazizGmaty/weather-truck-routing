"""DRF serializers for route analysis requests."""

from datetime import timezone
from rest_framework import serializers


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
        if value.tzinfo is None:
            return value.replace(tzinfo=timezone.utc)
        return value.astimezone(timezone.utc)
