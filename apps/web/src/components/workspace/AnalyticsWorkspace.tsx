"use client";

import { useEffect, useState } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { workspaceRequest, type Analytics } from "@/lib/workspace-api";
import { EmptyState, LoadingState, Notice, PageHeading } from "./WorkspaceUI";

const COLORS = ["#4f46e5", "#0ea5e9", "#10b981", "#f59e0b"];

export function AnalyticsWorkspace() {
  const [analytics, setAnalytics] = useState<Analytics | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void workspaceRequest<Analytics>("analytics")
      .then((data) => {
        if (active) setAnalytics(data);
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : "Could not load analytics.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="space-y-6">
      <PageHeading
        title="Recruitment Analytics"
        description="Live statistics and distributions computed from your PostgreSQL records."
      />
      {error && <Notice>{error}</Notice>}
      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white"><LoadingState label="Loading analytics..." /></div>
      ) : analytics ? (
        <>
          <section className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            {[
              ["Candidates", analytics.candidates],
              ["Jobs", analytics.jobs],
              ["Match runs", analytics.matches],
              ["Average match", `${analytics.average_match_percentage.toFixed(1)}%`],
            ].map(([label, value]) => (
              <div key={String(label)} className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
                <p className="text-xs font-medium text-slate-500">{label}</p>
                <p className="mt-2 text-2xl font-bold text-slate-900">{value}</p>
              </div>
            ))}
          </section>

          <div className="grid gap-6 lg:grid-cols-2">
            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <h3 className="text-base font-semibold text-slate-900">Matching score distribution</h3>
              <p className="mt-1 text-xs text-slate-500">Saved runs grouped by score range</p>
              {analytics.matches ? (
                <div className="mt-4 h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <PieChart>
                      <Pie
                        data={analytics.matching_distribution}
                        dataKey="count"
                        nameKey="range"
                        cx="50%"
                        cy="50%"
                        outerRadius={95}
                        label={({ name, value }) => `${name}: ${value}`}
                      >
                        {analytics.matching_distribution.map((entry, index) => (
                          <Cell key={entry.range} fill={COLORS[index % COLORS.length]} />
                        ))}
                      </Pie>
                      <Tooltip />
                    </PieChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="mt-4"><EmptyState title="No match runs yet" description="Run a candidate comparison to populate this chart." /></div>
              )}
            </section>

            <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
              <h3 className="text-base font-semibold text-slate-900">Most requested skills</h3>
              <p className="mt-1 text-xs text-slate-500">Required and preferred skills across open jobs</p>
              {analytics.skill_demand.length ? (
                <div className="mt-4 h-72">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={analytics.skill_demand} layout="vertical" margin={{ left: 12, right: 20 }}>
                      <CartesianGrid strokeDasharray="3 3" horizontal={false} />
                      <XAxis type="number" allowDecimals={false} />
                      <YAxis type="category" dataKey="skill" width={100} tick={{ fontSize: 11 }} />
                      <Tooltip />
                      <Bar dataKey="demand" fill="#4f46e5" radius={[0, 5, 5, 0]} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              ) : (
                <div className="mt-4"><EmptyState title="No open-job skills yet" description="Create open jobs with detected skills to see demand." /></div>
              )}
            </section>
          </div>
        </>
      ) : null}
    </div>
  );
}
