import type { Employer, Finding } from "../contract.js";
import { elapsedSince, messageOf, type RunState } from "../run.js";
import type { Source, SourceDeps } from "../source.js";

// The Findings from every Source in use. A failing Source becomes an Issue; the others carry on.
// Timeouts come with the first real Source.
export async function collectFindings(
  employer: Employer,
  sources: Source[],
  deps: SourceDeps,
  run: RunState,
): Promise<Finding[]> {
  const findings = await Promise.all(
    sources.map(async (source) => {
      const startedAt = Date.now();
      try {
        const found = await source.run(employer, deps);
        run.emit({ type: "source_run", source: source.id, findings: found.length, durationMs: elapsedSince(startedAt) });
        return found;
      } catch (error) {
        const issue = `The ${source.id} Source failed: ${messageOf(error)}`;
        run.issues.push(issue);
        run.emit({ type: "source_run", source: source.id, findings: 0, durationMs: elapsedSince(startedAt), issue });
        return [];
      }
    }),
  );
  return findings.flat();
}
