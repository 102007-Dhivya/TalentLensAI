"use client";

import { useEffect, useState, type FormEvent } from "react";
import { GitCompareArrows } from "lucide-react";
import {
  formatDate,
  workspaceRequest,
  type Candidate,
  type Job,
  type MatchResult,
  type PageResult,
} from "@/lib/workspace-api";
import { EmptyState, LoadingState, Notice, PageHeading } from "./WorkspaceUI";

export function CompareWorkspace() {
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [jobs, setJobs] = useState<Job[]>([]);
  const [candidateId, setCandidateId] = useState("");
  const [jobId, setJobId] = useState("");
  const [result, setResult] = useState<MatchResult | null>(null);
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
        if (active) setError(reason instanceof Error ? reason.message : "Could not load comparison data.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, []);

  async function compare(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!candidateId || !jobId) {
      setError("Choose both a candidate and a job.");
      return;
    }
    setRunning(true);
    setError(null);
    setResult(null);
    try {
      const comparison = await workspaceRequest<MatchResult>("matching/compare", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ candidate_id: candidateId, job_id: jobId }),
      });
      setResult(comparison);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Matching could not be completed.");
    } finally {
      setRunning(false);
    }
  }

  const selectedCandidate = candidates.find((candidate) => candidate.id === candidateId);
  const selectedJob = jobs.find((job) => job.id === jobId);

  return (
    <div className="space-y-6">
      <PageHeading
        title="Candidate Comparison"
        description="Run the existing hybrid skill matcher against saved candidate and job requirements."
      />

      <form onSubmit={compare} className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="grid gap-4 md:grid-cols-[1fr_auto_1fr] md:items-end">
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
          <GitCompareArrows className="hidden h-5 w-5 text-indigo-500 md:block" aria-hidden="true" />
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
              {jobs.map((job) => (
                <option key={job.id} value={job.id}>
                  {job.title} · {job.status.toLowerCase()}
                </option>
              ))}
            </select>
          </label>
        </div>
        {loading ? (
          <LoadingState label="Loading saved candidates and jobs..." />
        ) : !candidates.length || !jobs.length ? (
          <div className="mt-4">
            <EmptyState
              title="Candidates and jobs are needed"
              description="Upload a parsed resume and create a job description before comparing."
            />
          </div>
        ) : (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-slate-500">
              Candidate skills and required job skills are retrieved from PostgreSQL; semantic scoring uses the configured embedding model.
            </p>
            <button
              type="submit"
              disabled={running}
              className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
            >
              {running ? "Comparing..." : "Run comparison"}
            </button>
          </div>
        )}
      </form>

      {error && <Notice>{error}</Notice>}

      {result && (
        <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h3 className="text-base font-semibold text-slate-900">
                {selectedCandidate?.full_name || selectedCandidate?.file_name} · {selectedJob?.title}
              </h3>
              <p className="mt-1 text-xs text-slate-500">Saved to matching history · {formatDate(new Date().toISOString())}</p>
            </div>
            <div className="text-right">
              <p className="text-3xl font-bold tracking-tight text-indigo-700">
                {result.match_percentage.toFixed(1)}%
              </p>
              <p className="text-xs text-slate-500">{result.matched_count} of {result.total_required_skills} skills matched</p>
            </div>
          </div>

          <div className="mt-4 h-2 overflow-hidden rounded-full bg-slate-100">
            <div
              className="h-full rounded-full bg-indigo-600 transition-all"
              style={{ width: `${Math.min(100, Math.max(0, result.match_percentage))}%` }}
            />
          </div>

          <div className="mt-5 grid gap-5 lg:grid-cols-2">
            <div>
              <h4 className="text-sm font-semibold text-slate-800">Matched skills</h4>
              {result.matched_skills.length ? (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {result.matched_skills.map((skill) => (
                    <span key={skill} className="rounded-full bg-emerald-50 px-2.5 py-1 text-xs text-emerald-800">{skill}</span>
                  ))}
                </div>
              ) : (
                <p className="mt-2 text-sm text-slate-500">No matching skills found.</p>
              )}
            </div>
            <div>
              <h4 className="text-sm font-semibold text-slate-800">Missing skills</h4>
              {result.missing_skills.length ? (
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {result.missing_skills.map((skill) => (
                    <span key={skill} className="rounded-full bg-rose-50 px-2.5 py-1 text-xs text-rose-800">{skill}</span>
                  ))}
                </div>
              ) : (
                <p className="mt-2 text-sm text-slate-500">No required skills are missing.</p>
              )}
            </div>
          </div>

          <div className="mt-5 overflow-x-auto">
            <h4 className="mb-2 text-sm font-semibold text-slate-800">Similarity details</h4>
            <table className="w-full min-w-[500px] text-left text-sm">
              <thead className="border-b border-slate-100 text-xs text-slate-500">
                <tr>
                  <th className="px-2 py-2">Required skill</th>
                  <th className="px-2 py-2">Candidate skill</th>
                  <th className="px-2 py-2">Similarity</th>
                  <th className="px-2 py-2">Method</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {result.similarity_details.map((detail) => (
                  <tr key={detail.required_skill}>
                    <td className="px-2 py-2 font-medium text-slate-800">{detail.required_skill}</td>
                    <td className="px-2 py-2 text-slate-600">{detail.candidate_skill || "—"}</td>
                    <td className="px-2 py-2 text-slate-600">{(detail.similarity_score * 100).toFixed(1)}%</td>
                    <td className="px-2 py-2 text-xs text-slate-500">{detail.match_type || "No match"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
