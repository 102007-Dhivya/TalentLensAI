"use client";

import { useEffect, useRef, useState } from "react";
import { SidebarContent } from "./Sidebar";
import { Topbar } from "./Topbar";

interface DashboardShellProps {
  children: React.ReactNode;
  userName: string;
}

export function DashboardShell({ children, userName }: DashboardShellProps) {
  const [mobileOpen, setMobileOpen] = useState(false);
  const [mlReachable, setMlReachable] = useState<boolean | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);

  useEffect(() => {
    let active = true;
    async function checkHealth() {
      try {
        const res = await fetch("/api/health", { cache: "no-store" });
        if (!res.ok) {
          if (active) setMlReachable(false);
          return;
        }
        const json = (await res.json()) as { mlService?: { reachable?: boolean } };
        if (active) {
          setMlReachable(Boolean(json.mlService?.reachable));
        }
      } catch {
        if (active) setMlReachable(false);
      }
    }
    checkHealth();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;

    if (mobileOpen && !dialog.open) {
      dialog.showModal();
    } else if (!mobileOpen && dialog.open) {
      dialog.close();
    }
  }, [mobileOpen]);

  return (
    <div className="flex min-h-dvh w-full bg-slate-50 text-slate-900">
      {/* Desktop persistent sidebar */}
      <aside className="hidden w-64 shrink-0 border-r border-slate-800 lg:block">
        <div className="sticky top-0 h-dvh">
          <SidebarContent />
        </div>
      </aside>

      {/* Mobile native modal dialog drawer */}
      <dialog
        ref={dialogRef}
        id="mobile-nav-drawer"
        aria-label="Mobile navigation drawer"
        onClose={() => setMobileOpen(false)}
        onClick={(event) => {
          if (event.target === dialogRef.current) {
            setMobileOpen(false);
          }
        }}
        className="m-0 h-dvh max-h-none w-72 max-w-[85dvw] border-0 bg-transparent p-0 backdrop:bg-slate-950/60 backdrop:backdrop-blur-xs lg:hidden"
      >
        <div className="h-full w-full">
          <SidebarContent
            showCloseButton
            onClose={() => setMobileOpen(false)}
            onNavigate={() => setMobileOpen(false)}
          />
        </div>
      </dialog>

      {/* Main content region */}
      <div className="flex min-w-0 flex-1 flex-col">
        <Topbar
          onOpenMobileMenu={() => setMobileOpen(true)}
          isMobileMenuOpen={mobileOpen}
          mlReachable={mlReachable}
          userName={userName}
        />

        <main className="flex-1 overflow-y-auto px-4 py-6 sm:px-6 lg:px-8">
          <div className="mx-auto max-w-7xl">{children}</div>
        </main>
      </div>
    </div>
  );
}
