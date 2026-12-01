"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import {
  Briefcase,
  FileSearch,
  GitCompareArrows,
  Layers,
  Sparkles,
  Users,
} from "lucide-react";
import { ServiceHealthCard } from "@/components/dashboard/ServiceHealthCard";
import { StageReadinessChart } from "@/components/dashboard/StageReadinessChart";
import {
  formatDate,
  workspaceRequest,
  type Analytics,
} from "@/lib/workspace-api";
import { EmptyState, LoadingState, Notice, PageHeading } from "./WorkspaceUI";

const MODULES = [
  {
    href: "/candidates",
    title: "Resume Parsing & Skills",
    description: "Upload PDF and DOCX resumes and review extracted skills.",
    icon: FileSearch,
  },
  {
    href: "/jobs",
    title: "Job Descriptions",
    description: "Create roles and extract required and preferred skills.",
    icon: Briefcase,
  },
  {
    href: "/compare",
    title: "Candidate Comparison",
    description: "Run explainable semantic matching for a role.",
    icon: GitCompareArrows,
  },
  {
    href: "/skill-gap",
    title: "Skill Gap Roadmaps",
    description: "Prioritize missing skills and learning resources.",
    icon: Layers,
  },
];

export function OverviewDashboard() {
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
        if (active) setError(reason instanceof Error ? reason.message : "Could not load dashboard data.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  const metrics = analytics
    ? [
        { label: "Candidates", value: analytics.candidates, hint: "Recruiter-owned profiles", icon: Users },
        { label: "Jobs", value: analytics.jobs, hint: "Saved job descriptions", icon: Briefcase },
        { label: "Matches Run", value: analytics.matches, hint: "Persisted comparisons", icon: Sparkles },
        { label: "Skill Gap Plans", value: analytics.skill_gap_analyses, hint: "Saved analyses", icon: Layers },
      ]
    : [];

  return (
    <div className="space-y-6">
      <PageHeading
        title="Overview"
        description="A live snapshot of your recruiter workspace and connected services."
      />
      {error && <Notice>{error}</Notice>}

      {loading ? (
        <div className="rounded-xl border border-slate-200 bg-white"><LoadingState label="Loading workspace metrics..." /></div>
      ) : analytics ? (
        <section aria-label="Workspace Metrics" className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
          {metrics.map((metric) => {
            const Icon = metric.icon;
            return (
              <div key={metric.label} className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-medium text-slate-500">{metric.label}</span>
                  <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-indigo-50 text-indigo-600">
                    <Icon className="h-4 w-4" aria-hidden="true" />
                  </span>
                </div>
                <p className="mt-3 text-2xl font-bold tracking-tight text-slate-900">{metric.value}</p>
                <p className="mt-1 text-xs text-slate-500">{metric.hint}</p>
              </div>
            );
          })}
        </section>
      ) : null}

      <ServiceHealthCard />

      {analytics && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <div className="min-w-0 lg:col-span-2">
            <StageReadinessChart analytics={analytics} />
          </div>
          <section aria-label="Recent Activity" className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
            <h2 className="text-base font-semibold text-slate-900">Recent activity</h2>
            <p className="mt-1 text-xs text-slate-500">Latest candidate, job, match, and gap analysis events</p>
            {analytics.recent_activity.length ? (
              <ol className="mt-4 space-y-3">
                {analytics.recent_activity.slice(0, 7).map((activity, index) => (
                  <li key={`${activity.kind}-${activity.created_at}-${index}`} className="flex items-start gap-3">
                    <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-indigo-500" />
                    <div className="min-w-0">
                      <p className="truncate text-sm font-medium text-slate-800">{activity.label}</p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {activity.kind.replace("_", " ")} · {formatDate(activity.created_at)}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            ) : (
              <div className="mt-4">
                <EmptyState title="No activity yet" description="Your saved candidates, jobs, and analyses will appear here." />
              </div>
            )}
          </section>
        </div>
      )}

      <section aria-label="Workspace Modules" className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <h2 className="text-base font-semibold text-slate-900">Platform Modules</h2>
        <p className="mt-1 text-xs text-slate-500">Continue to the core recruitment intelligence workflows</p>
        <div className="mt-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
          {MODULES.map((module) => {
            const Icon = module.icon;
            return (
              <Link
                key={module.href}
                href={module.href}
                className="rounded-lg border border-slate-200 p-3 transition-colors hover:border-indigo-300 hover:bg-indigo-50/30"
              >
                <Icon className="h-4 w-4 text-indigo-600" aria-hidden="true" />
                <p className="mt-2 text-sm font-semibold text-slate-900">{module.title}</p>
                <p className="mt-1 text-xs text-slate-500">{module.description}</p>
              </Link>
            );
          })}
        </div>
      </section>
    </div>
  );
}
