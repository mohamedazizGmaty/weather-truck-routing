import type { RouteAnalysisResponse, RouteAnalyzeRequest } from "../types/routing";

const API_BASE_URL = (
  import.meta.env.VITE_API_BASE_URL || "http://localhost:8000"
).replace(/\/+$/, "");

export async function analyzeRoutes(
  payload: RouteAnalyzeRequest,
  signal?: AbortSignal
): Promise<RouteAnalysisResponse> {
  const response = await fetch(`${API_BASE_URL}/api/routes/analyze/`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify(payload),
    signal,
  });

  const data = await response.json().catch(() => null);
  if (!response.ok) {
    const message =
      data?.error ||
      (data?.details ? JSON.stringify(data.details) : null) ||
      `Request failed with status ${response.status}`;
    throw new Error(message);
  }

  return data as RouteAnalysisResponse;
}
