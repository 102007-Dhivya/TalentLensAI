export interface NavItem {
  label: string;
  href: string;
  icon: "dashboard" | "jobs" | "candidates" | "compare" | "analytics" | "gaps";
  stage: string;
}

export const NAV_ITEMS: NavItem[] = [
  {
    label: "Overview",
    href: "/",
    icon: "dashboard",
    stage: "Active",
  },
  {
    label: "Job Descriptions",
    href: "/jobs",
    icon: "jobs",
    stage: "Stage 4",
  },
  {
    label: "Candidates",
    href: "/candidates",
    icon: "candidates",
    stage: "Stage 3",
  },
  {
    label: "Compare",
    href: "/compare",
    icon: "compare",
    stage: "Stage 7",
  },
  {
    label: "Skill Gap Analysis",
    href: "/skill-gap",
    icon: "gaps",
    stage: "AI",
  },
  {
    label: "Analytics",
    href: "/analytics",
    icon: "analytics",
    stage: "Stage 7",
  },
];
