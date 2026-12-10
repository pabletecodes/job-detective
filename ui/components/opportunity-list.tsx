"use client";

import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useState } from "react";
import { StateBadge } from "@/components/report/state-badge";
import { ResearchModal } from "@/components/research-modal";
import { formatDate } from "@/components/format-date";
import { Button } from "@/components/ui/button";
import { api, queryKeys, refetchIntervalFor } from "@/lib/research-api-client";

/** The home page: every Opportunity, newest first, refreshed while a Research Run is Running, and the New opportunity button. */
export function OpportunityList() {
  const [modalOpen, setModalOpen] = useState(false);
  const opportunities = useQuery({
    queryKey: queryKeys.opportunities,
    queryFn: api.listOpportunities,
    refetchInterval: (query) => refetchIntervalFor(query.state.data?.map((o) => o.state)),
  });

  return (
    <>
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-semibold">Opportunities</h1>
        <div className="flex items-center gap-2">
          <Button asChild variant="outline">
            <Link href="/profile">Profile</Link>
          </Button>
          <Button onClick={() => setModalOpen(true)}>New opportunity</Button>
        </div>
      </div>
      <SearchUnreachableAlert />
      {opportunities.isPending ? (
        <p className="text-muted-foreground">Loading…</p>
      ) : opportunities.isError ? (
        <p role="alert" className="text-red-800">
          {opportunities.error.message}
        </p>
      ) : opportunities.data.length === 0 ? (
        <p className="text-muted-foreground">No Opportunities yet.</p>
      ) : (
        <ul className="flex flex-col divide-y overflow-hidden rounded-xl border bg-card shadow-sm">
          {opportunities.data.map((o) => (
            <li key={o.id}>
              <Link
                href={`/opportunities/${encodeURIComponent(o.id)}`}
                className="flex items-center justify-between gap-4 px-5 py-4 hover:bg-accent"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium">{o.role}</p>
                  <p className="truncate text-sm text-muted-foreground">{o.company}</p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-1">
                  {o.state ? (
                    <>
                      <span className="text-xs tracking-wide text-muted-foreground uppercase">Latest Research Run</span>
                      <span className="flex items-center gap-2">
                        <span className="text-sm text-muted-foreground">{formatDate(o.date)}</span>
                        <StateBadge state={o.state} />
                      </span>
                    </>
                  ) : (
                    <span className="text-sm text-muted-foreground">{formatDate(o.date)}</span>
                  )}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {modalOpen && <ResearchModal onClose={() => setModalOpen(false)} />}
    </>
  );
}

// An alert while web search is unreachable, since Research Runs started then can't search.
function SearchUnreachableAlert() {
  const health = useQuery({ queryKey: queryKeys.health, queryFn: api.searchHealth, refetchInterval: 30_000 });
  if (!health.data || health.data.reachable) return null;
  return (
    <p role="alert" className="rounded-md border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
      {health.data.reason} Research Runs started now can't search the web. Run <code>npm run searxng:start</code>.
    </p>
  );
}
