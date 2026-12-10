"use client";

import { type ReactNode, useEffect, useRef } from "react";
import { formatDate } from "@/components/format-date";
import { RunDetails } from "@/components/report/run-details";
import { StateBadge, stateLabel } from "@/components/report/state-badge";
import { Button } from "@/components/ui/button";
import type { ResearchRunView as ResearchRun } from "@/service/opportunities";

/**
 * Everything about the Research Run on show, in one line: its state, its start date, which picks another of the
 * Opportunity's runs when it has more than one, its details behind an info icon, and Re-run.
 */
export function RunBar({
  runs,
  run,
  onPick,
  onRerun,
}: {
  runs: ResearchRun[];
  run: ResearchRun;
  onPick: (runId: string) => void;
  onRerun: () => void;
}) {
  return (
    <div className="flex items-center gap-3">
      <StateBadge state={run.state} />
      {runs.length > 1 ? (
        <select
          aria-label="Research Run"
          value={run.runId}
          onChange={(e) => onPick(e.target.value)}
          className="cursor-pointer rounded-md bg-transparent py-1 text-sm text-muted-foreground hover:text-foreground"
        >
          {runs.map((r, i) => (
            <option key={r.runId} value={r.runId}>
              {formatDate(r.startedAt)} · {stateLabel[r.state]}
              {i === 0 ? " (latest)" : ""}
            </option>
          ))}
        </select>
      ) : (
        <span className="text-sm text-muted-foreground">{formatDate(run.startedAt)}</span>
      )}
      {run.result && (
        <RunInfo>
          <RunDetails meta={run.result.meta} />
        </RunInfo>
      )}
      <Button onClick={onRerun}>Re-run</Button>
    </div>
  );
}

// An info icon that opens the run's details, closing again on a click elsewhere or Escape.
function RunInfo({ children }: { children: ReactNode }) {
  const details = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (event: Event) => {
      const el = details.current;
      if (!el) return;
      if (event instanceof KeyboardEvent ? event.key === "Escape" : !el.contains(event.target as Node)) el.open = false;
    };
    document.addEventListener("click", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("click", close);
      document.removeEventListener("keydown", close);
    };
  }, []);
  return (
    <details ref={details} className="relative">
      <summary
        aria-label="About this Research Run"
        className="flex cursor-pointer list-none text-muted-foreground hover:text-foreground [&::-webkit-details-marker]:hidden"
      >
        <svg
          width="16"
          height="16"
          viewBox="0 0 16 16"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeLinecap="round"
          aria-hidden
        >
          <circle cx="8" cy="8" r="6.75" />
          <path d="M8 7.25v4" />
          <circle cx="8" cy="4.75" r="0.5" fill="currentColor" stroke="none" />
        </svg>
      </summary>
      <div className="absolute top-7 right-0 z-10 w-80 rounded-xl border bg-card p-4 shadow-lg">{children}</div>
    </details>
  );
}
