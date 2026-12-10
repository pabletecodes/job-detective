import type { ResearchResult } from "../../../src/core/contract.js";

/** How a Research Run went: its model, steps, tokens, cost, duration and sources. */
export function RunDetails({ meta }: { meta: ResearchResult["meta"] }) {
  const details: [string, string][] = [
    ["Model", meta.model],
    ["Steps", String(meta.steps)],
    ["Tokens", `${meta.inputTokens.toLocaleString("en")} in / ${meta.outputTokens.toLocaleString("en")} out`],
    ["Cost", meta.costUsd === null ? "unknown cost" : `$${meta.costUsd.toFixed(4)}`],
    ["Duration", `${(meta.durationMs / 1000).toFixed(1)}s`],
    ["Sources", meta.sources.join(", ") || "none"],
  ];
  return (
    <dl className="grid gap-1.5 text-sm">
      {details.map(([label, value]) => (
        <div key={label} className="flex justify-between gap-6">
          <dt className="text-muted-foreground">{label}</dt>
          <dd className="text-right font-medium [overflow-wrap:anywhere]">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
