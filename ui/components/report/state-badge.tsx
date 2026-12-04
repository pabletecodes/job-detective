import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

/**
 * Where a Research Run stands. Ok, Partial and Failed are its Research Result's Status; Running and
 * Interrupted are for a Research Run with no Research Result yet, depending on whether the server is running it.
 */
export type ResearchRunState = "running" | "ok" | "partial" | "failed" | "interrupted";

const label: Record<ResearchRunState, string> = {
  running: "Running",
  ok: "Ok",
  partial: "Partial",
  failed: "Failed",
  interrupted: "Interrupted",
};

const colours: Record<ResearchRunState, string> = {
  running: "border-transparent bg-blue-100 text-blue-800",
  ok: "border-transparent bg-green-100 text-green-800",
  partial: "border-transparent bg-amber-100 text-amber-800",
  failed: "border-transparent bg-red-100 text-red-800",
  interrupted: "border-transparent bg-neutral-200 text-neutral-700",
};

/** A Research Run's state, in the glossary's words. */
export function StateBadge({ state }: { state: ResearchRunState }) {
  return (
    <Badge data-state={state} className={cn("rounded-full px-3", colours[state])}>
      {label[state]}
    </Badge>
  );
}
