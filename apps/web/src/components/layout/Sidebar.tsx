"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  BrainCircuit,
  Briefcase,
  GitCompareArrows,
  LayoutDashboard,
  Sparkles,
  Users,
  X,
} from "lucide-react";
import { NAV_ITEMS, type NavItem } from "./nav-items";

function NavIcon({ icon, className }: { icon: NavItem["icon"]; className?: string }) {
  switch (icon) {
    case "dashboard":
      return <LayoutDashboard className={className} aria-hidden="true" />;
    case "jobs":
      return <Briefcase className={className} aria-hidden="true" />;
    case "candidates":
      return <Users className={className} aria-hidden="true" />;
    case "compare":
      return <GitCompareArrows className={className} aria-hidden="true" />;
    case "analytics":
      return <BarChart3 className={className} aria-hidden="true" />;
    case "gaps":
      return <BrainCircuit className={className} aria-hidden="true" />;
  }
}

interface SidebarContentProps {
  onNavigate?: () => void;
  showCloseButton?: boolean;
  onClose?: () => void;
}

export function SidebarContent({
  onNavigate,
  showCloseButton = false,
  onClose,
}: SidebarContentProps) {
  const pathname = usePathname();

  return (
    <div className="flex h-full flex-col bg-slate-950 text-slate-100">
      <div className="flex h-16 shrink-0 items-center justify-between border-b border-slate-800/80 px-5">
        <Link
          href="/"
          onClick={onNavigate}
          className="flex items-center gap-2.5 text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 rounded-md"
        >
          <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-indigo-600 text-white shadow-sm">
            <Sparkles className="h-5 w-5" aria-hidden="true" />
          </span>
          <div className="leading-tight">
            <span className="block text-sm font-semibold tracking-tight">TalentLens AI</span>
            <span className="block text-[11px] font-medium text-slate-400">
              Skill Gap Intelligence
            </span>
          </div>
        </Link>

        {showCloseButton && (
          <button
            type="button"
            onClick={onClose}
            aria-label="Close navigation menu"
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-800 hover:text-white focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        )}
      </div>

      <nav
        aria-label="Primary Navigation"
        className="flex-1 space-y-1 overflow-y-auto overscroll-contain px-3 py-4"
      >
        <p className="px-3 pb-2 text-[11px] font-semibold uppercase tracking-wider text-slate-500">
          Recruiter Workspace
        </p>

        {NAV_ITEMS.map((item) => {
          const isActive =
            item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);

          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onNavigate}
              aria-current={isActive ? "page" : undefined}
              className={`group flex items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-400 ${
                isActive
                  ? "bg-indigo-600/20 text-white ring-1 ring-inset ring-indigo-500/40"
                  : "text-slate-300 hover:bg-slate-900 hover:text-white"
              }`}
            >
              <span className="flex items-center gap-3 min-w-0">
                <NavIcon
                  icon={item.icon}
                  className={`h-4 w-4 shrink-0 ${
                    isActive
                      ? "text-indigo-400"
                      : "text-slate-400 group-hover:text-slate-200"
                  }`}
                />
                <span className="truncate">{item.label}</span>
              </span>
              <span
                className={`ml-2 shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold ${
                  item.stage === "Active"
                    ? "bg-emerald-500/15 text-emerald-300"
                    : "bg-slate-800 text-slate-400"
                }`}
              >
                {item.stage}
              </span>
            </Link>
          );
        })}
      </nav>

      <div className="shrink-0 border-t border-slate-800/80 p-4">
        <div className="rounded-lg bg-slate-900/90 p-3 ring-1 ring-slate-800">
          <div className="flex items-center justify-between">
            <span className="text-xs font-semibold text-slate-200">Private workspace</span>
            <span className="inline-flex h-2 w-2 rounded-full bg-emerald-400" />
          </div>
          <p className="mt-1 text-[11px] leading-relaxed text-slate-400">
            Candidate and job records are scoped to your recruiter account.
          </p>
        </div>
      </div>
    </div>
  );
}
