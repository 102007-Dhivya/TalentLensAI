"use client";

import { usePathname, useRouter } from "next/navigation";
import { Menu, Activity, ShieldCheck, LogOut } from "lucide-react";
import { NAV_ITEMS } from "./nav-items";

interface TopbarProps {
  onOpenMobileMenu: () => void;
  isMobileMenuOpen: boolean;
  mlReachable: boolean | null;
  userName: string;
}

export function Topbar({
  onOpenMobileMenu,
  isMobileMenuOpen,
  mlReachable,
  userName,
}: TopbarProps) {
  const router = useRouter();
  const pathname = usePathname();
  const currentNav =
    NAV_ITEMS.find((item) =>
      item.href === "/" ? pathname === "/" : pathname.startsWith(item.href)
    ) ?? NAV_ITEMS[0];

  async function handleSignOut() {
    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });
      if (!response.ok) {
        throw new Error(`Sign-out returned HTTP ${response.status}`);
      }
      router.replace("/login");
      router.refresh();
    } catch (error) {
      console.error("Could not sign out.", error);
    }
  }

  return (
    <header className="sticky top-0 z-20 flex h-16 shrink-0 items-center justify-between gap-4 border-b border-slate-200 bg-white/90 px-4 backdrop-blur-sm sm:px-6 lg:px-8">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileMenu}
          aria-label="Open navigation menu"
          aria-expanded={isMobileMenuOpen}
          aria-controls="mobile-nav-drawer"
          className="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 lg:hidden"
        >
          <Menu className="h-5 w-5" aria-hidden="true" />
        </button>

        <div className="min-w-0">
          <h1 className="truncate text-base font-semibold text-slate-900 sm:text-lg">
            {currentNav.label}
          </h1>
          <p className="hidden truncate text-xs text-slate-500 sm:block">
            AI-Powered Recruitment &amp; Skill Gap Intelligence Platform
          </p>
        </div>
      </div>

      <div className="flex items-center gap-3 shrink-0">
        <div
          className={`inline-flex items-center gap-2 rounded-full border px-3 py-1 text-xs font-medium ${
            mlReachable === null
              ? "border-slate-200 bg-slate-50 text-slate-600"
              : mlReachable
                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                : "border-amber-200 bg-amber-50 text-amber-800"
          }`}
        >
          <Activity className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span className="hidden sm:inline">ML API:</span>
          <span>
            {mlReachable === null
              ? "Checking..."
              : mlReachable
                ? "Online"
                : "Offline"}
          </span>
        </div>

        <div className="flex items-center gap-2 rounded-full border border-slate-200 bg-slate-50 py-1 pl-2 pr-3">
          <span className="flex h-7 w-7 items-center justify-center rounded-full bg-indigo-100 text-indigo-700">
            <ShieldCheck className="h-4 w-4" aria-hidden="true" />
          </span>
          <div className="hidden text-left leading-tight md:block">
            <span className="block text-xs font-semibold text-slate-800">
              {userName}
            </span>
            <span className="block text-[10px] text-slate-500">Recruiter account</span>
          </div>
        </div>
        <button
          type="button"
          onClick={() => void handleSignOut()}
          className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-slate-200 px-2.5 text-xs font-medium text-slate-600 hover:bg-slate-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500"
          aria-label="Sign out"
        >
          <LogOut className="h-4 w-4" aria-hidden="true" />
          <span className="hidden lg:inline">Sign out</span>
        </button>
      </div>
    </header>
  );
}
