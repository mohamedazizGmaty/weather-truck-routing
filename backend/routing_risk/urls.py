"""URL routes for routing_risk app."""

from django.urls import path

from routing_risk.views import analyze_route_view, health_check

urlpatterns = [
    path("health/", health_check, name="health-check"),
    path("routes/analyze/", analyze_route_view, name="routes-analyze"),
]
