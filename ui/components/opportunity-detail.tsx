"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { type ReactNode, useState } from "react";
import { ResearchModal } from "@/components/research-modal";
import { ResearchRunView } from "@/components/research-run-view";
import { RunBar } from "@/components/run-bar";
import { api, formFromRun, queryKeys, refetchIntervalFor, type ResearchForm } from "@/lib/research-api-client";

/**
 * The Opportunity page: one Research Run's Report, the latest unless another is picked, under one line with that
 * run's state, its start date to pick another run, its details and a Re-run button that opens the New opportunity
 * modal pre-filled with its input.
 */
export function OpportunityDetail({ id }: { id: string }) {
  const [rerunWith, setRerunWith] = useState<ResearchForm | null>(null);
  const [pickedRunId, setPickedRunId] = useState<string | null>(null);
  const opportunity = useQuery({
    queryKey: queryKeys.opportunity(id),
    queryFn: () => api.getOpportunity(id),
    refetchInterval: (query) => refetchIntervalFor(query.state.data?.runs.map((run) => run.state)),
  });

  if (opportunity.isPending) return <Page>Loading…</Page>;
  if (opportunity.isError) return <Page>{opportunity.error.message}</Page>;

  const { url, runs } = opportunity.data;
  const run = runs.find((r) => r.runId === pickedRunId) ?? runs[0];

  return (
    <Page
      bar={
        run && <RunBar runs={runs} run={run} onPick={setPickedRunId} onRerun={() => setRerunWith(formFromRun(run))} />
      }
    >
      {!run?.result?.report && (
        <a href={url} target="_blank" rel="noopener noreferrer" className="truncate text-sm text-primary hover:underline">
          {url} ↗
        </a>
      )}
      {run ? (
        <ResearchRunView run={run} />
      ) : (
        <p className="text-muted-foreground">This Opportunity has no Research Runs yet.</p>
      )}
      {rerunWith && <ResearchModal initial={rerunWith} rerunOf={id} onClose={() => setRerunWith(null)} />}
    </Page>
  );
}

function Page({ bar, children }: { bar?: ReactNode; children: ReactNode }) {
  return (
    <>
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <Link href="/" className="text-sm text-muted-foreground hover:underline">
          ← Opportunities
        </Link>
        {bar}
      </div>
      {children}
    </>
  );
}
