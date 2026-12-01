import Link from "next/link";
import { ArrowRight } from "lucide-react";

interface UpcomingStagePlaceholderProps {
  title: string;
  stageLabel: string;
  description: string;
  capabilities: string[];
}

export function UpcomingStagePlaceholder({
  title,
  stageLabel,
  description,
  capabilities,
}: UpcomingStagePlaceholderProps) {
  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-slate-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <span className="inline-flex items-center rounded-full bg-indigo-50 px-2.5 py-1 text-xs font-semibold text-indigo-700">
              {stageLabel}
            </span>
            <h2 className="mt-2 text-xl font-semibold text-slate-900">{title}</h2>
            <p className="mt-1 max-w-2xl text-sm text-slate-600">{description}</p>
          </div>
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
          >
            Back to Overview
            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
          </Link>
        </div>

        <div className="mt-6 border-t border-slate-100 pt-5">
          <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500">
            Planned Module Scope
          </h3>
          <ul className="mt-3 grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            {capabilities.map((cap) => (
              <li
                key={cap}
                className="flex items-start gap-2 rounded-lg border border-slate-100 bg-slate-50/60 px-3.5 py-2.5 text-sm text-slate-700"
              >
                <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-indigo-500" />
                <span>{cap}</span>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </div>
  );
}
