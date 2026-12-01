export interface MlDatabaseHealth {
  configured: boolean;
  status: "connected" | "disconnected" | "not_configured";
  detail: string;
}

export interface MlHealthResponse {
  status: "ok" | "degraded";
  service: string;
  version: string;
  environment: string;
  python_version: string;
  timestamp_utc: string;
  database: MlDatabaseHealth;
}

export interface MlServiceStatus {
  reachable: boolean;
  latencyMs: number | null;
  data: MlHealthResponse | null;
  error: string | null;
}

const DEFAULT_ML_API_URL = "http://127.0.0.1:8000";

export function getMlApiBaseUrl(): string {
  return (process.env.ML_API_BASE_URL || DEFAULT_ML_API_URL).replace(/\/+$/, "");
}

export async function fetchMlHealth(timeoutMs = 2500): Promise<MlServiceStatus> {
  const baseUrl = getMlApiBaseUrl();
  const startedAt = Date.now();
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(`${baseUrl}/api/v1/health`, {
      method: "GET",
      cache: "no-store",
      signal: controller.signal,
    });

    const latencyMs = Date.now() - startedAt;

    if (!response.ok) {
      return {
        reachable: false,
        latencyMs,
        data: null,
        error: `ML API returned HTTP ${response.status}`,
      };
    }

    const data = (await response.json()) as MlHealthResponse;
    return {
      reachable: true,
      latencyMs,
      data,
      error: null,
    };
  } catch (err) {
    const message =
      err instanceof Error
        ? err.name === "AbortError"
          ? `Timed out after ${timeoutMs}ms`
          : err.message
        : "Unknown connection error";

    return {
      reachable: false,
      latencyMs: null,
      data: null,
      error: message,
    };
  } finally {
    clearTimeout(timer);
  }
}
