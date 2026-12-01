"use client";

import { useEffect, useState, type FormEvent } from "react";
import { BookOpenCheck } from "lucide-react";
import {
  workspaceRequest,
  type Candidate,
  type Job,
  type PageResult,
  type SkillGapResult,
} from "@/lib/workspace-api";
import { EmptyState, LoadingState, Notice, PageHeading } from "./WorkspaceUI";

export function SkillGapWorkspace() {
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [candidateId, setCandidateId] = useState("");
  const [jobId, setJobId] = useState("");
  const [result, setResult] = useState<SkillGapResult | null>(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([
      workspaceRequest<PageResult<Candidate>>("candidates?page=1&page_size=100"),
      workspaceRequest<PageResult<Job>>("jobs?page=1&page_size=100"),
    ])
      .then(([candidateResult, jobResult]) => {
        if (!active) return;
        const readyCandidates = candidateResult.items.filter((item) => item.parse_status === "COMPLETED");
        setCandidates(readyCandidates);
        setJobs(jobResult.items);
        setCandidateId(readyCandidates[0]?.id ?? "");
        setJobId(jobResult.items.find((item) => item.status === "OPEN")?.id ?? jobResult.items[0]?.id ?? "");
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : "Could not load analysis data.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function analyze(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!candidateId || !jobId) {
      setError("Choose both a candidate and a job.");
      return;
    }
    setRunning(true);
    setError(null);
    setResult(null);
    try {
      const analysis = await workspaceRequest<SkillGapResult>("skill-gap/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ candidate_id: candidateId, job_id: jobId }),
      });
      setResult(analysis);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Skill-gap analysis failed.");
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="space-y-6">
      <PageHeading
        title="Skill Gap Analysis"
        description="Compare a candidate's saved skills with the role and review prioritized learning recommendations."
      />

      <form onSubmit={analyze} className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="grid gap-4 md:grid-cols-2">
          <label>
            <span className="mb-1.5 block text-xs font-medium text-slate-600">Candidate</span>
            <select
              value={candidateId}
              onChange={(event) => setCandidateId(event.target.value)}
              disabled={loading || candidates.length === 0}
              required
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm"
            >
              <option value="">Select candidate</option>
              {candidates.map((candidate) => (
                <option key={candidate.id} value={candidate.id}>
                  {candidate.full_name || candidate.file_name}
                </option>
              ))}
            </select>
          </label>
          <label>
            <span className="mb-1.5 block text-xs font-medium text-slate-600">Job</span>
            <select
              value={jobId}
              onChange={(event) => setJobId(event.target.value)}
              disabled={loading || jobs.length === 0}
              required
              className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2.5 text-sm"
            >
              <option value="">Select job</option>
              {jobs.map((job) => <option key={job.id} value={job.id}>{job.title}</option>)}
            </select>
          </label>
        </div>
        {loading ? (
          <LoadingState label="Loading saved candidates and jobs..." />
        ) : !candidates.length || !jobs.length ? (
          <div className="mt-4">
            <EmptyState
              title="Candidates and jobs are needed"
              description="Upload a parsed resume and create a job description before analyzing skill gaps."
            />
          </div>
        ) : (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-500">Required job skills are treated as high priority; preferred skills are medium priority.</p>
            <button
              type="submit"
              disabled={running}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {running ? "Analyzing..." : "Analyze skill gaps"}
            </button>
          </div>
        )}
      </form>

      {error && <Notice>{error}</Notice>}
      {result && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h3 className="text-base font-semibold text-slate-900">Development roadmap</h3>
              <p className="mt-1 text-sm text-slate-500">
                {result.matched_skills.length} skills matched · {result.missing_skill_count} gaps identified
              </p>
            </div>
            <BookOpenCheck className="h-5 w-5 text-indigo-600" aria-hidden="true" />
          </div>
          {result.skill_gaps.length ? (
            <ol className="mt-4 space-y-3">
              {result.skill_gaps.map((gap, index) => (
                <li key={gap.skill} className="flex gap-3 rounded-lg border border-slate-100 p-3">
                  <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-indigo-50 text-xs font-semibold text-indigo-700">
                    {index + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <p className="text-sm font-semibold text-slate-900">{gap.skill}</p>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                        gap.severity === "high" ? "bg-rose-50 text-rose-700" : "bg-amber-50 text-amber-800"
                      }`}>
                        {gap.severity} priority
                      </span>
                    </div>
                    <p className="mt-1 text-sm text-slate-600">{gap.recommended_resource}</p>
                  </div>
                </li>
              ))}
            </ol>
          ) : (
            <div className="mt-4">
              <EmptyState title="No skill gaps found" description="The candidate's saved skills cover the selected job requirements." />
            </div>
          )}
        </section>
      )}
    </div>
  );
}
