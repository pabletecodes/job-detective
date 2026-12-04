import { ResearchResultView } from "@/components/report/research-result-view";
import { StateBadge } from "@/components/report/state-badge";
import type { ResearchRunView as ResearchRun } from "@/service/opportunities";

/**
 * One Research Run on the Opportunity page: its Report through the Report components once it has a Research Result,
 * or what it is doing instead while it is Running or after it was Interrupted.
 */
export function ResearchRunView({ run }: { run: ResearchRun }) {
  if (run.result) return <ResearchResultView result={run.result} />;
  return (
    <div className="flex flex-col gap-2 rounded-xl border px-6 py-5">
      <StateBadge state={run.state} />
      <p className="text-muted-foreground">
        {run.state === "running"
          ? "This Research Run is still running. Its Report appears here when it finishes."
          : "This Research Run stopped before it finished, because the server stopped. Re-run it to get a Report."}
      </p>
    </div>
  );
}

/** When a Research Run started, as the job seeker reads it. */
export function formatDate(iso: string): string {
  return new Date(iso).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" });
}
