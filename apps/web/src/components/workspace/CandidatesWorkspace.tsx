"use client";

import { useEffect, useRef, useState, type DragEvent, type FormEvent } from "react";
import { Download, FileUp, Search, Trash2, UserRound } from "lucide-react";
import {
  formatDate,
  workspaceRequest,
  type Candidate,
  type PageResult,
} from "@/lib/workspace-api";
import { EmptyState, LoadingState, Notice, PageHeading, Pagination } from "./WorkspaceUI";

const PAGE_SIZE = 10;

export function CandidatesWorkspace() {
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(0);
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState("");
  const [parseStatus, setParseStatus] = useState("");
  const [refresh, setRefresh] = useState(0);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [file, setFile] = useState<File | null>(null);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [details, setDetails] = useState<Candidate | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    const query = new URLSearchParams({
      page: String(page),
      page_size: String(PAGE_SIZE),
    });
    if (search.trim()) query.set("search", search.trim());
    if (parseStatus) query.set("parse_status", parseStatus);

    void workspaceRequest<PageResult<Candidate>>(`candidates?${query}`)
      .then((result) => {
        if (!active) return;
        setCandidates(result.items);
        setTotal(result.total);
        setPages(result.pages);
      })
      .catch((reason: unknown) => {
        if (active) setError(reason instanceof Error ? reason.message : "Could not load candidates.");
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [page, parseStatus, refresh, search]);

  function chooseFile(nextFile: File | undefined) {
    setNotice(null);
    setError(null);
    if (!nextFile) return;
    const extension = nextFile.name.toLowerCase().split(".").pop();
    if (!["pdf", "docx"].includes(extension ?? "")) {
      setError("Choose a PDF or DOCX resume.");
      return;
    }
    if (nextFile.size > 10 * 1024 * 1024) {
      setError("Resume files must be 10 MB or smaller.");
      return;
    }
    setFile(nextFile);
  }

  function handleDrop(event: DragEvent<HTMLDivElement>) {
    event.preventDefault();
    chooseFile(event.dataTransfer.files[0]);
  }

  async function handleUpload(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!file) {
      setError("Select a resume before uploading.");
      return;
    }
    setUploading(true);
    setError(null);
    setNotice(null);
    try {
      const body = new FormData();
      body.append("file", file);
      const result = await workspaceRequest<{ full_name: string | null; filename: string }>(
        "resumes/parse",
        { method: "POST", body },
      );
      setNotice(`Parsed and saved ${result.full_name || result.filename}.`);
      setFile(null);
      if (fileInput.current) fileInput.current.value = "";
      setLoading(true);
      setPage(1);
      setRefresh((value) => value + 1);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Resume upload failed.");
    } finally {
      setUploading(false);
    }
  }

  async function toggleDetails(candidateId: string) {
    if (expandedId === candidateId) {
      setExpandedId(null);
      setDetails(null);
      return;
    }
    setExpandedId(candidateId);
    setDetailLoading(true);
    setDetails(null);
    try {
      setDetails(await workspaceRequest<Candidate>(`candidates/${candidateId}`));
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not load candidate details.");
    } finally {
      setDetailLoading(false);
    }
  }

  async function deleteCandidate(candidate: Candidate) {
    const label = candidate.full_name || candidate.file_name;
    if (!window.confirm(`Permanently delete ${label} and its uploaded resume?`)) return;
    setError(null);
    setNotice(null);
    try {
      await workspaceRequest<void>(`candidates/${candidate.id}`, { method: "DELETE" });
      setNotice(`${label} and its resume were deleted.`);
      setLoading(true);
      setRefresh((value) => value + 1);
      if (expandedId === candidate.id) setExpandedId(null);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "Could not delete candidate.");
    }
  }

  return (
    <div className="space-y-6">
      <PageHeading
        title="Candidates"
        description="Upload resumes, review extracted profile details, and search your recruiter-owned candidate pool."
      />

      <form
        onSubmit={handleUpload}
        className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs"
      >
        <div
          onDragOver={(event) => event.preventDefault()}
          onDrop={handleDrop}
          className="rounded-xl border-2 border-dashed border-indigo-200 bg-indigo-50/40 px-4 py-6 text-center"
        >
          <FileUp className="mx-auto h-7 w-7 text-indigo-600" aria-hidden="true" />
          <p className="mt-2 text-sm font-semibold text-slate-800">
            Drop a resume here or choose a file
          </p>
          <p className="mt-1 text-xs text-slate-500">PDF or DOCX · 10 MB maximum</p>
          <input
            ref={fileInput}
            type="file"
            accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
            onChange={(event) => chooseFile(event.target.files?.[0])}
            className="sr-only"
            aria-label="Choose a PDF or DOCX resume"
          />
          <button
            type="button"
            onClick={() => fileInput.current?.click()}
            className="mt-3 rounded-lg border border-indigo-200 bg-white px-3 py-1.5 text-sm font-medium text-indigo-700 hover:bg-indigo-50"
          >
            Browse files
          </button>
          {file && <p className="mt-2 text-xs text-slate-600">Selected: {file.name}</p>}
        </div>
        <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-slate-500">
            Parsing extracts contact details, education/experience when present, and catalogued skills.
          </p>
          <button
            type="submit"
            disabled={!file || uploading}
            className="rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {uploading ? "Parsing resume..." : "Upload and parse"}
          </button>
        </div>
      </form>

      {error && <Notice>{error}</Notice>}
      {notice && <Notice kind="success">{notice}</Notice>}

      <section className="rounded-xl border border-slate-200 bg-white p-5 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="text-base font-semibold text-slate-900">Candidate directory</h3>
          <div className="flex flex-wrap gap-2">
            <label className="relative">
              <span className="sr-only">Search candidates</span>
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-slate-400" aria-hidden="true" />
              <input
                type="search"
                placeholder="Search candidates"
                value={search}
                onChange={(event) => {
                  setLoading(true);
                  setPage(1);
                  setSearch(event.target.value);
                }}
                className="w-56 rounded-lg border border-slate-200 py-2 pl-8 pr-3 text-sm outline-none focus:border-indigo-400"
              />
            </label>
            <label>
              <span className="sr-only">Filter parse status</span>
              <select
                value={parseStatus}
                onChange={(event) => {
                  setLoading(true);
                  setPage(1);
                  setParseStatus(event.target.value);
                }}
                className="rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-700"
              >
                <option value="">All statuses</option>
                <option value="COMPLETED">Completed</option>
                <option value="FAILED">Failed</option>
                <option value="PENDING">Pending</option>
              </select>
            </label>
          </div>
        </div>

        {loading ? (
          <LoadingState label="Loading candidates..." />
        ) : candidates.length === 0 ? (
          <div className="mt-4">
            <EmptyState
              title={search || parseStatus ? "No candidates match these filters" : "No candidates yet"}
              description="Upload a PDF or DOCX resume to begin building your candidate pool."
            />
          </div>
        ) : (
          <>
            <div className="mt-4 overflow-x-auto">
              <table className="w-full min-w-[760px] text-left text-sm">
                <thead className="border-b border-slate-100 text-xs uppercase tracking-wide text-slate-500">
                  <tr>
                    <th className="px-3 py-3 font-semibold">Candidate</th>
                    <th className="px-3 py-3 font-semibold">Skills</th>
                    <th className="px-3 py-3 font-semibold">Experience</th>
                    <th className="px-3 py-3 font-semibold">Status</th>
                    <th className="px-3 py-3 font-semibold">Added</th>
                    <th className="px-3 py-3 font-semibold"><span className="sr-only">Actions</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {candidates.map((candidate) => (
                    <tr key={candidate.id} className="align-top">
                      <td className="px-3 py-3">
                        <button
                          type="button"
                          onClick={() => void toggleDetails(candidate.id)}
                          className="text-left font-semibold text-slate-900 hover:text-indigo-700"
                        >
                          {candidate.full_name || candidate.file_name}
                        </button>
                        <p className="mt-0.5 text-xs text-slate-500">
                          {candidate.email || candidate.file_name}
                        </p>
                      </td>
                      <td className="max-w-64 px-3 py-3">
                        <div className="flex flex-wrap gap-1">
                          {candidate.skills.slice(0, 4).map((skill) => (
                            <span key={skill.name} className="rounded-full bg-indigo-50 px-2 py-0.5 text-xs text-indigo-700">
                              {skill.name}
                            </span>
                          ))}
                          {candidate.skills.length > 4 && (
                            <span className="text-xs text-slate-500">+{candidate.skills.length - 4}</span>
                          )}
                          {candidate.skills.length === 0 && <span className="text-xs text-slate-400">No skills detected</span>}
                        </div>
                      </td>
                      <td className="px-3 py-3 text-slate-600">
                        {candidate.total_experience_years === null
                          ? "Not found"
                          : `${candidate.total_experience_years} yrs`}
                      </td>
                      <td className="px-3 py-3">
                        <span className={`rounded-full px-2 py-1 text-xs font-medium ${
                          candidate.parse_status === "COMPLETED"
                            ? "bg-emerald-50 text-emerald-700"
                            : candidate.parse_status === "FAILED"
                              ? "bg-rose-50 text-rose-700"
                              : "bg-amber-50 text-amber-800"
                        }`}>
                          {candidate.parse_status.toLowerCase()}
                        </span>
                      </td>
                      <td className="whitespace-nowrap px-3 py-3 text-xs text-slate-500">
                        {formatDate(candidate.created_at)}
                      </td>
                      <td className="px-3 py-3">
                        <div className="flex items-center gap-2">
                          <a
                            href={`/api/candidates/${candidate.id}/resume`}
                            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-indigo-700"
                            aria-label={`Download resume for ${candidate.full_name || candidate.file_name}`}
                            title="Download resume"
                          >
                            <Download className="h-4 w-4" aria-hidden="true" />
                          </a>
                          <button
                            type="button"
                            onClick={() => void deleteCandidate(candidate)}
                            className="rounded-md p-1.5 text-slate-500 hover:bg-rose-50 hover:text-rose-700"
                            aria-label={`Delete ${candidate.full_name || candidate.file_name}`}
                            title="Delete candidate"
                          >
                            <Trash2 className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {expandedId && (
              <div className="mt-4 rounded-lg border border-indigo-100 bg-indigo-50/30 p-4">
                {detailLoading ? (
                  <LoadingState label="Loading profile..." />
                ) : details ? (
                  <div>
                    <div className="flex items-center gap-2">
                      <UserRound className="h-4 w-4 text-indigo-600" aria-hidden="true" />
                      <h4 className="font-semibold text-slate-900">{details.full_name || details.file_name}</h4>
                    </div>
                    <div className="mt-3 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-4">
                      <p><span className="text-slate-500">Email:</span> {details.email || "Not found"}</p>
                      <p><span className="text-slate-500">Phone:</span> {details.phone || "Not found"}</p>
                      <p><span className="text-slate-500">Education:</span> {details.highest_education || "Not found"}</p>
                      <p><span className="text-slate-500">Resume:</span> {details.file_type}</p>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      {details.skills.map((skill) => (
                        <span key={skill.name} className="rounded-full bg-white px-2.5 py-1 text-xs text-slate-700 ring-1 ring-slate-200">
                          {skill.name} · {skill.category}
                        </span>
                      ))}
                    </div>
                  </div>
                ) : null}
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
