"use client";

import { useEffect, useState, type FormEvent } from "react";
import { BriefcaseBusiness, Search, Trash2 } from "lucide-react";
import {
  formatDate,
  workspaceRequest,
  type Job,
  type PageResult,
} from "@/lib/workspace-api";
import { EmptyState, LoadingState, Notice, PageHeading, Pagination } from "./WorkspaceUI";

const PAGE_SIZE = 10;

export function JobsWorkspace() {
  const [jobs, setJobs] = useState<Job[]>([]);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [jobStatus, setJobStatus] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [editingJob, setEditingJob] = useState<Job | null>(null);

  useEffect(() => {
    let active = true;
    const query = new URLSearchParams({
      page: String(page),
      page_size: String(PAGE_SIZE),
    });
    if (search.trim()) query.set("search", search.trim());
    if (jobStatus) query.set("job_status", jobStatus);

    void workspaceRequest<PageResult<Job>>(`jobs?${query}`)
      .then((result) => {
        if (!active) return;
        setJobs(result.items);
        setTotal(result.total);
        setPages(result.pages);
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : "Could not load jobs.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [jobStatus, page, refresh, search]);

  async function createJob(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const formData = new FormData(form);
    const title = String(formData.get("title") ?? "").trim();
    const description = String(formData.get("description") ?? "").trim();
    if (title.length < 2 || description.length < 20) {
      setError("Enter a title and a description with at least 20 characters.");
      return;
    }

    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const result = await workspaceRequest<{ title: string; total_detected_skills: number }>(
        "jobs/parse",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ title, description }),
        },
      );
      form.reset();
      setLoading(true);
      setPage(1);
      setRefresh((value) => value + 1);
      setNotice(`Saved "${result.title}" and extracted ${result.total_detected_skills} skills.`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not save this job.");
    } finally {
      setSaving(false);
    }
  }

  async function toggleDetails(job: Job) {
    if (expandedId === job.id) {
      setExpandedId(null);
      setEditingJob(null);
      return;
    }
    setExpandedId(job.id);
    setEditingJob(null);
    setError(null);
    try {
      const details = await workspaceRequest<Job>(`jobs/${job.id}`);
      setEditingJob(details);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load job details.");
    }
  }

  async function saveJob(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingJob) return;
    const formData = new FormData(event.currentTarget);
    const title = String(formData.get("title") ?? "").trim();
    const description = String(formData.get("description") ?? "").trim();
    const status = String(formData.get("status") ?? "");
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const updated = await workspaceRequest<Job>(`jobs/${editingJob.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ title, description, status }),
      });
      setEditingJob(updated);
      setLoading(true);
      setRefresh((value) => value + 1);
      setNotice(`Updated "${updated.title}".`);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not update this job.");
    } finally {
      setSaving(false);
    }
  }

  async function deleteJob(job: Job) {
    if (!window.confirm(`Permanently delete "${job.title}" and its skill requirements?`)) return;
    setError(null);
    setNotice(null);
    try {
      await workspaceRequest<void>(`jobs/${job.id}`, { method: "DELETE" });
      setNotice(`Deleted "${job.title}".`);
      setLoading(true);
      setExpandedId(null);
      setEditingJob(null);
      setRefresh((value) => value + 1);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not delete this job.");
    }
  }

  return (
    <div className="space-y-6">
      <PageHeading
        title="Job Descriptions"
        description="Create roles, extract required and preferred skills, and manage open requisitions."
      />

      <form
        onSubmit={createJob}
        className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
      >
        <div className="mb-4 flex items-center gap-2">
          <BriefcaseBusiness className="h-4 w-4 text-indigo-600" aria-hidden="true" />
          <h3 className="text-base font-semibold text-slate-900">Create a job</h3>
        </div>
        <div className="grid gap-3 md:grid-cols-3">
          <label className="md:col-span-1">
            <span className="mb-1.5 block text-xs font-medium text-slate-600">Job title</span>
            <input
              name="title"
              required
              minLength={2}
              maxLength={200}
              placeholder="e.g. Senior Data Engineer"
              className="w-full rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-indigo-400"
            />
          </label>
          <label className="md:col-span-2">
            <span className="mb-1.5 block text-xs font-medium text-slate-600">Description</span>
            <textarea
              name="description"
              required
              minLength={20}
              maxLength={20000}
              rows={4}
              placeholder="Describe the role, required experience, and preferred skills..."
              className="w-full resize-y rounded-lg border border-slate-200 px-3 py-2 text-sm outline-none focus:border-indigo-400"
            />
          </label>
        </div>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-500">
            Skill importance is inferred from job-description language and saved with the role.
          </p>
          <button
            type="submit"
            disabled={saving}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {saving ? "Saving..." : "Save job"}
          </button>
        </div>
      </form>

      {error && <Notice>{error}</Notice>}
      {notice && <Notice kind="success">{notice}</Notice>}

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-base font-semibold text-slate-900">Saved jobs</h3>
          <div className="flex flex-wrap gap-2">
            <label className="relative">
              <span className="sr-only">Search jobs</span>
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" aria-hidden="true" />
              <input
                type="search"
                placeholder="Search jobs"
                value={search}
                onChange={(event) => {
                  setLoading(true);
                  setPage(1);
                  setSearch(event.target.value);
                }}
                className="w-52 rounded-lg border border-slate-200 py-2 pl-8 pr-3 text-sm outline-none focus:border-indigo-400"
              />
            </label>
            <label>
              <span className="sr-only">Filter job status</span>
              <select
                value={jobStatus}
                onChange={(event) => {
                  setLoading(true);
                  setPage(1);
                  setJobStatus(event.target.value);
                }}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              >
                <option value="">All statuses</option>
                <option value="OPEN">Open</option>
                <option value="PAUSED">Paused</option>
                <option value="CLOSED">Closed</option>
              </select>
            </label>
          </div>
        </div>

        {loading ? (
          <LoadingState label="Loading jobs..." />
        ) : jobs.length === 0 ? (
          <div className="mt-4">
            <EmptyState
              title={search || jobStatus ? "No jobs match these filters" : "No jobs yet"}
              description="Create a job description above to parse and save its skill requirements."
            />
          </div>
        ) : (
          <>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[700px] text-left text-sm">
                <thead className="border-b border-slate-100 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-3 py-3 font-semibold">Job</th>
                    <th className="px-3 py-3 font-semibold">Skills</th>
                    <th className="px-3 py-3 font-semibold">Status</th>
                    <th className="px-3 py-3 font-semibold">Created</th>
                    <th className="px-3 py-3 font-semibold"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {jobs.map((job) => (
                    <tr key={job.id} className="align-top">
                      <td className="px-3 py-3">
                        <button
                          type="button"
                          onClick={() => void toggleDetails(job)}
                          className="text-left font-semibold text-slate-900 hover:text-indigo-700"
                        >
                          {job.title}
                        </button>
                        <p className="mt-0.5 max-w-sm truncate text-xs text-slate-500">{job.raw_description}</p>
                      </td>
                      <td className="max-w-72 px-3 py-3">
                        <div className="flex flex-wrap gap-1">
                          {job.skills.slice(0, 5).map((skill) => (
                            <span
                              key={skill.name}
                              title={skill.importance?.toLowerCase()}
                              className={`rounded-full px-2 py-0.5 text-xs ${
                                skill.importance === "PREFERRED"
                                  ? "bg-amber-50 text-amber-800"
                                  : "bg-indigo-50 text-indigo-700"
                              }`}
                            >
                              {skill.name}
                            </span>
                          ))}
                          {job.skills.length > 5 && <span className="text-xs text-slate-500">+{job.skills.length - 5}</span>}
                          {!job.skills.length && <span className="text-xs text-slate-400">No skills detected</span>}
                        </div>
                      </td>
                      <td className="px-3 py-3">
                        <span className={`rounded-full px-2 py-1 text-xs font-medium ${
                          job.status === "OPEN" ? "bg-emerald-50 text-emerald-700" : "bg-slate-100 text-slate-600"
                        }`}>
                          {job.status.toLowerCase()}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-xs text-slate-500">{formatDate(job.created_at)}</td>
                      <td className="px-3 py-3">
                        <button
                          type="button"
                          onClick={() => void deleteJob(job)}
                          className="rounded-md p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-700"
                          aria-label={`Delete ${job.title}`}
                          title="Delete job"
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {expandedId && (
              <div className="mt-4 rounded-lg border border-indigo-100 bg-indigo-50/30 p-4">
                {!editingJob ? (
                  <LoadingState label="Loading job details..." />
                ) : (
                  <form onSubmit={saveJob} className="space-y-3">
                    <h4 className="text-sm font-semibold text-slate-900">Edit job details</h4>
                    <div className="grid gap-3 md:grid-cols-3">
                      <label>
                        <span className="mb-1 block text-xs font-medium text-slate-600">Title</span>
                        <input
                          name="title"
                          required
                          minLength={2}
                          maxLength={200}
                          defaultValue={editingJob.title}
                          className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                        />
                      </label>
                      <label>
                        <span className="mb-1 block text-xs font-medium text-slate-600">Status</span>
                        <select
                          name="status"
                          defaultValue={editingJob.status}
                          className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                        >
                          <option value="OPEN">Open</option>
                          <option value="PAUSED">Paused</option>
                          <option value="CLOSED">Closed</option>
                        </select>
                      </label>
                      <div className="text-xs text-slate-600">
                        {editingJob.skills.length} extracted skills
                      </div>
                    </div>
                    <label className="block">
                      <span className="mb-1 block text-xs font-medium text-slate-600">Description</span>
                      <textarea
                        name="description"
                        required
                        minLength={20}
                        maxLength={20000}
                        rows={5}
                        defaultValue={editingJob.raw_description}
                        className="w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm"
                      />
                    </label>
                    <button
                      type="submit"
                      disabled={saving}
                      className="rounded-lg bg-indigo-600 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50"
                    >
                      {saving ? "Saving..." : "Save changes and re-parse skills"}
                    </button>
                  </form>
                )}
              </div>
            )}
            <div className="mt-4">
              <Pagination
                page={page}
                pages={pages}
                total={total}
                onChange={(nextPage) => {
                  setLoading(true);
                  setPage(nextPage);
                }}
              />
            </div>
          </>
        )}
      </section>
    </div>
  );
}
