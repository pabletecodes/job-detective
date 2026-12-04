"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { type ReactNode, useState } from "react";
import { StateBadge } from "@/components/report/state-badge";
import { ResearchModal } from "@/components/research-modal";
import { formatDate } from "@/components/format-date";
import { ResearchRunView } from "@/components/research-run-view";
import { Button } from "@/components/ui/button";
import { api, formFromRun, queryKeys, refetchIntervalFor, type ResearchForm } from "@/lib/research-api-client";
import type { ResearchRunView as ResearchRun } from "@/service/opportunities";

/**
 * The Opportunity page: the latest Research Run's Report, its earlier Research Runs newest first, each one opening to
 * its Report, and a Re-run button on each that opens the New research modal pre-filled with that run's input.
 */
export function OpportunityDetail({ id }: { id: string }) {
  const [rerunWith, setRerunWith] = useState<ResearchForm | null>(null);
  const opportunity = useQuery({
    queryKey: queryKeys.opportunity(id),
    queryFn: () => api.getOpportunity(id),
    refetchInterval: (query) => refetchIntervalFor(query.state.data?.runs.map((run) => run.state)),
  });

  if (opportunity.isPending) return <Page>Loading…</Page>;
  if (opportunity.isError) return <Page>{opportunity.error.message}</Page>;

  const { url, runs } = opportunity.data;
  const [latest, ...earlier] = runs;
  const rerun = (run: ResearchRun) => setRerunWith(formFromRun(run));

  return (
    <Page>
      <div className="flex flex-wrap items-center justify-between gap-4">
        <a href={url} target="_blank" rel="noopener noreferrer" className="truncate text-sm text-primary hover:underline">
          {url} ↗
        </a>
        {latest && <Button onClick={() => rerun(latest)}>Re-run</Button>}
      </div>

      {latest ? (
        <>
          <p className="text-sm text-muted-foreground">Latest Research Run, started {formatDate(latest.startedAt)}</p>
          <ResearchRunView run={latest} />
        </>
      ) : (
        <p className="text-muted-foreground">This Opportunity has no Research Runs yet.</p>
      )}

      {earlier.length > 0 && (
        <section className="flex flex-col gap-3">
          <h2 className="text-xl font-semibold">Earlier Research Runs</h2>
          {earlier.map((run) => (
            <details key={run.runId} className="rounded-xl border">
              <summary className="flex cursor-pointer items-center justify-between gap-4 px-5 py-3">
                <span>{formatDate(run.startedAt)}</span>
                <StateBadge state={run.state} />
              </summary>
              <div className="flex flex-col gap-4 border-t p-5">
                <div className="flex justify-end">
                  <Button variant="outline" size="sm" onClick={() => rerun(run)}>
                    Re-run with this input
                  </Button>
                </div>
                <ResearchRunView run={run} />
              </div>
            </details>
          ))}
        </section>
      )}

      {rerunWith && <ResearchModal initial={rerunWith} rerunOf={id} onClose={() => setRerunWith(null)} />}
    </Page>
  );
}

function Page({ children }: { children: ReactNode }) {
  return (
    <main className="mx-auto flex max-w-4xl flex-col gap-6 px-6 py-12">
      <Link href="/" className="text-sm text-muted-foreground hover:underline">
        ← Opportunities
      </Link>
      {children}
    </main>
  );
}
