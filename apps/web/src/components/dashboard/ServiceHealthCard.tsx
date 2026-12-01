"use client";

import { useCallback, useEffect, useState } from "react";
import { CheckCircle2, AlertTriangle, RefreshCw, Database, Cpu } from "lucide-react";
import type { MlServiceStatus } from "@/lib/ml-client";

interface ApiHealthPayload {
  frontend: {
    status: string;
    framework: string;
    timestampUtc: string;
  };
  mlService: MlServiceStatus & { baseUrl: string };
}

export function ServiceHealthCard() {
  const [health, setHealth] = useState<ApiHealthPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const fetchHealthPayload = useCallback(async (): Promise<{
    data: ApiHealthPayload | null;
    error: string | null;
  }> => {
    try {
      const response = await fetch("/api/health", { cache: "no-store" });
      if (!response.ok) {
        return {
          data: null,
          error: `Health endpoint returned HTTP ${response.status}`,
        };
      }
      const data = (await response.json()) as ApiHealthPayload;
      return { data, error: null };
    } catch (err) {
      return {
        data: null,
        error: err instanceof Error ? err.message : "Failed to inspect service health",
      };
    }
  }, []);

  const handleRefresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    const result = await fetchHealthPayload();
    if (result.error) {
      setError(result.error);
    } else {
      setHealth(result.data);
    }
    setLoading(false);
  }, [fetchHealthPayload]);

  useEffect(() => {
    let active = true;
    void fetchHealthPayload().then((result) => {
      if (!active) return;
      if (result.error) {
        setError(result.error);
      } else {
        setHealth(result.data);
      }
      setLoading(false);
    });
    return () => {
      active = false;
    };
  }, [fetchHealthPayload]);

  const ml = health?.mlService;
  const dbStatus = ml?.data?.database.status;

  return (
    <section
      aria-label="Live System Health"
      className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Live Service Diagnostics
          </h2>
          <p className="text-xs text-slate-500">
            Real-time connectivity check between Next.js BFF, FastAPI ML API, and PostgreSQL
          </p>
        </div>

        <button
          type="button"
          onClick={() => void handleRefresh()}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
        >
          <RefreshCw
            className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`}
            aria-hidden="true"
          />
          Refresh
        </button>
      </div>

      {error ? (
        <div className="mt-4 rounded-lg border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800">
          {error}
        </div>
      ) : (
        <div className="mt-4 grid grid-cols-1 gap-4 md:grid-cols-3">
          {/* Frontend BFF */}
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Web &amp; BFF Tier
              </span>
              <CheckCircle2 className="h-4 w-4 text-emerald-600" aria-hidden="true" />
            </div>
            <p className="mt-2 text-sm font-semibold text-slate-900">
              Next.js App Router
            </p>
            <p className="mt-1 text-xs text-slate-600">
              Status:{" "}
              <span className="font-medium text-emerald-700">
                {health ? "Healthy" : "Checking..."}
              </span>
            </p>
          </div>

          {/* FastAPI ML Service */}
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                FastAPI ML Service
              </span>
              {ml?.reachable ? (
                <Cpu className="h-4 w-4 text-emerald-600" aria-hidden="true" />
              ) : (
                <AlertTriangle className="h-4 w-4 text-amber-600" aria-hidden="true" />
              )}
            </div>
            <p className="mt-2 text-sm font-semibold text-slate-900">
              {ml?.reachable ? `Online (${ml.latencyMs ?? 0}ms)` : "Not Reachable"}
            </p>
            <p className="mt-1 truncate text-xs text-slate-600" title={ml?.error ?? ml?.baseUrl}>
              {ml?.reachable && ml.data
                ? `Python ${ml.data.python_version} • v${ml.data.version}`
                : ml?.error ?? "Start FastAPI on port 8000"}
            </p>
          </div>

          {/* PostgreSQL */}
          <div className="rounded-lg border border-slate-200 bg-slate-50/70 p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                PostgreSQL
              </span>
              <Database
                className={`h-4 w-4 ${
                  dbStatus === "connected" ? "text-emerald-600" : "text-amber-600"
                }`}
                aria-hidden="true"
              />
            </div>
            <p className="mt-2 text-sm font-semibold text-slate-900">
              {dbStatus === "connected"
                ? "Connected"
                : dbStatus === "disconnected"
                  ? "Unreachable"
                  : dbStatus === "not_configured"
                    ? "Awaiting Local DB URL"
                    : "Pending ML API"}
            </p>
            <p className="mt-1 text-xs text-slate-600">
              {ml?.data?.database.detail ?? "Schema modeled via Prisma ORM"}
            </p>
          </div>
        </div>
      )}
    </section>
  );
}
