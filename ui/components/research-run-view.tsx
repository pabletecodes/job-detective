import { ResearchResultView } from "@/components/report/research-result-view";
import type { ResearchRunView as ResearchRun } from "@/service/opportunities";

/**
 * One Research Run on the Opportunity page: its Report through the Report components once it has a Research Result,
 * or what it is doing instead while it is Running or after it was Interrupted.
 */
export function ResearchRunView({ run }: { run: ResearchRun }) {
  if (run.result) return <ResearchResultView result={run.result} />;
  return (
    <div className="rounded-2xl border bg-card px-8 py-7 shadow-sm">
      <p className="text-muted-foreground">
        {run.state === "running"
          ? "This Research Run is still running. Its Report appears here when it finishes."
          : "This Research Run stopped before it finished, because the server stopped. Re-run it to get a Report."}
      </p>
    </div>
  );
}
