import type { Employer, Finding } from "../contract.js";
import type { ResearchContext } from "../context.js";
import { elapsedSince, messageOf, type RunState } from "../run.js";
import type { Source, SourceResult } from "../source.js";

class SourceTimeout extends Error {}

// The Findings from every Source in use, run in parallel, each within the time limit in ctx. A Source's own Issues
// join the run's; a Source that throws or runs out of time becomes an Issue, and the others carry on.
export async function collectFindings(
  postingUrl: string,
  employer: Employer,
  { sources, search, fetcher, http, ats, sourceTimeoutMs }: ResearchContext,
  run: RunState,
): Promise<Finding[]> {
  // Gives up on the Source when its time is up, aborting the signal it was given so its requests stop too.
  async function runInTime(source: Source): Promise<SourceResult> {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const timeUp = new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => {
        // Settles first, so a Source that rejects as soon as it is aborted still counts as out of time.
        const timeout = new SourceTimeout();
        reject(timeout);
        controller.abort(timeout);
      }, sourceTimeoutMs);
    });
    try {
      const deps = { search, fetcher, http, ats, signal: controller.signal };
      return await Promise.race([source.run(employer, postingUrl, deps), timeUp]);
    } finally {
      clearTimeout(timer);
    }
  }

  const findings = await Promise.all(
    sources.map(async (source) => {
      const startedAt = Date.now();
      try {
        const found = await runInTime(source);
        run.issues.push(...found.issues);
        run.emit({ type: "source_run", source: source.id, findings: found.findings.length, durationMs: elapsedSince(startedAt) });
        return found.findings;
      } catch (error) {
        const issue =
          error instanceof SourceTimeout
            ? `The ${source.id} Source ran out of time after ${sourceTimeoutMs / 1000}s, so its Findings are missing.`
            : `The ${source.id} Source failed: ${messageOf(error)}`;
        run.issues.push(issue);
        run.emit({ type: "source_run", source: source.id, findings: 0, durationMs: elapsedSince(startedAt), issue });
        return [];
      }
    }),
  );
  return findings.flat();
}
