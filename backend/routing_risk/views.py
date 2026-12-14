"""API views for weather-aware truck routing."""

from rest_framework import status
from rest_framework.decorators import api_view
from rest_framework.response import Response

from routing_risk.geo_weather import (
    RoutingServiceError,
    RoutingValidationError,
    analyze_routes,
)
from routing_risk.serializers import RouteAnalyzeRequestSerializer


@api_view(["GET"])
def health_check(request):
    """Lightweight health check endpoint for deployment probes."""
    return Response({"status": "ok"})


@api_view(["POST"])
def analyze_route_view(request):
    """Analyze 3 candidate truck routes with hourly checkpoint weather and 0-48h heatmap."""
    serializer = RouteAnalyzeRequestSerializer(data=request.data)
    if not serializer.is_valid():
        return Response(
            {
                "error": "Invalid request parameters.",
                "details": serializer.errors,
            },
            status=status.HTTP_400_BAD_REQUEST,
        )

    data = serializer.validated_data
    try:
        result = analyze_routes(
            origin_query=data["origin"],
            destination_query=data["destination"],
            departure_dt=data["departure_time"],
            load_weight_lbs=data["load_weight_lbs"],
            interval_miles=int(data["checkpoint_interval_miles"]),
        )
    except RoutingValidationError as exc:
        return Response(
            {"error": str(exc)},
            status=status.HTTP_400_BAD_REQUEST,
        )
    except RoutingServiceError as exc:
        return Response(
            {"error": str(exc)},
            status=status.HTTP_502_BAD_GATEWAY,
        )
    except Exception as exc:  # pragma: no cover - defensive fallback
        return Response(
            {"error": f"Unexpected server error: {exc}"},
            status=status.HTTP_500_INTERNAL_SERVER_ERROR,
        )

    return Response(result, status=status.HTTP_200_OK)
