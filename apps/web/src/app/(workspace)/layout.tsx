import { redirect } from "next/navigation";
import { DashboardShell } from "@/components/layout/DashboardShell";
import { getCurrentRecruiter } from "@/lib/auth";

export default async function WorkspaceLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  const recruiter = await getCurrentRecruiter();
  if (!recruiter) redirect("/login");

  return <DashboardShell userName={recruiter.fullName}>{children}</DashboardShell>;
}
