export interface Skill {
  name: string;
  category: string;
  importance?: "REQUIRED" | "PREFERRED";
  confidence?: number;
  estimated_years?: number | null;
  min_years?: number | null;
  weight?: number;
}

export interface Candidate {
  id: string;
  full_name: string | null;
  email: string | null;
  phone: string | null;
  file_name: string;
  file_type: "PDF" | "DOCX";
  parsed_sections: Record<string, unknown> | null;
  total_experience_years: number | null;
  highest_education: string | null;
  parse_status: "PENDING" | "PROCESSING" | "COMPLETED" | "FAILED";
  parse_error: string | null;
  created_at: string;
  updated_at: string;
  skills: Skill[];
}

export interface Job {
  id: string;
  title: string;
  department: string | null;
  location: string | null;
  employment_type: string;
  min_experience_years: number;
  education_level: string | null;
  raw_description: string;
  status: "OPEN" | "PAUSED" | "CLOSED";
  created_at: string;
  updated_at: string;
  skills: Skill[];
}

export interface PageResult<T> {
  items: T[];
  page: number;
  page_size: number;
  total: number;
  pages: number;
}

export interface MatchResult {
  match_percentage: number;
  total_required_skills: number;
  matched_count: number;
  matched_skills: string[];
  missing_skills: string[];
  similarity_details: Array<{
    required_skill: string;
    candidate_skill: string | null;
    similarity_score: number;
    matched: boolean;
    match_type: "EXACT" | "ALIAS" | "SEMANTIC" | null;
  }>;
}

export interface SkillGapResult {
  analysis_id?: string;
  total_required_skills: number;
  matched_skills: string[];
  missing_skill_count: number;
  skill_gaps: Array<{
    skill: string;
    severity: "high" | "medium";
    recommended_resource: string;
  }>;
}

export interface Analytics {
  candidates: number;
  jobs: number;
  matches: number;
  average_match_percentage: number;
  skill_gap_analyses: number;
  matching_distribution: Array<{ range: string; count: number }>;
  skill_demand: Array<{ skill: string; demand: number }>;
  recent_activity: Array<{
    created_at: string;
    kind: "candidate" | "job" | "match" | "skill_gap";
    label: string;
  }>;
}

export async function workspaceRequest<T>(
  path: string,
  init?: RequestInit,
): Promise<T> {
  const response = await fetch(`/api/${path.replace(/^\/+/, "")}`, {
    ...init,
    cache: "no-store",
  });
  if (response.status === 204) return undefined as T;

  const contentType = response.headers.get("content-type") ?? "";
  const payload: unknown = contentType.includes("application/json")
    ? await response.json()
    : await response.text();
  if (!response.ok) {
    const message =
      typeof payload === "object" &&
      payload !== null &&
      "detail" in payload &&
      typeof payload.detail === "string"
        ? payload.detail
        : typeof payload === "object" &&
            payload !== null &&
            "error" in payload &&
            typeof payload.error === "string"
          ? payload.error
          : `Request failed with HTTP ${response.status}`;
    throw new Error(message);
  }
  return payload as T;
}

export function formatDate(value: string): string {
  return new Intl.DateTimeFormat(undefined, {
    dateStyle: "medium",
  }).format(new Date(value));
}
