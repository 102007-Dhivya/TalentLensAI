"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import type { Analytics } from "@/lib/workspace-api";

export function StageReadinessChart({ analytics }: { analytics: Analytics }) {
  const data = [
    { metric: "Candidates", count: analytics.candidates },
    { metric: "Jobs", count: analytics.jobs },
    { metric: "Matches", count: analytics.matches },
    { metric: "Gap plans", count: analytics.skill_gap_analyses },
  ];

  return (
    <section
      aria-label="Recruitment workspace activity"
      className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
    >
      <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-slate-900">
            Recruitment Workspace Activity
          </h2>
          <p className="text-xs text-slate-500">
            Live records and completed analyses in your recruiter workspace
          </p>
        </div>
        <span className="rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-medium text-indigo-700">
          {analytics.matches} matches
        </span>
      </div>

      <div className="h-64 w-full min-w-0">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart
            data={data}
            margin={{ top: 8, right: 12, left: -16, bottom: 0 }}
          >
            <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
            <XAxis
              dataKey="metric"
              tick={{ fontSize: 12, fill: "#64748b" }}
              axisLine={{ stroke: "#cbd5e1" }}
              tickLine={false}
            />
            <YAxis
              allowDecimals={false}
              tick={{ fontSize: 12, fill: "#64748b" }}
              axisLine={false}
              tickLine={false}
            />
            <Tooltip
              formatter={(value) => [`${value ?? 0}`, "Records"]}
              contentStyle={{
                borderRadius: "0.5rem",
                borderColor: "#e2e8f0",
                fontSize: "12px",
              }}
            />
            <Bar dataKey="count" fill="#4f46e5" radius={[6, 6, 0, 0]} maxBarSize={48} />
          </BarChart>
        </ResponsiveContainer>
      </div>
    </section>
  );
}
