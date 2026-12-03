import { z } from "zod";
import type { ToolSpec } from "./llm.js";
import type { RunState } from "./run.js";
import type { PageFetcher, SearchProvider } from "./web.js";

// A tool the agent researches with. `run` gives the output for the agent and a few words on it for the Trace,
// or throws an Error whose message goes back to the agent.
export type WebTool = ToolSpec & { run(input: unknown): Promise<{ output: string; summary: string }> };

const WebSearchInput = z.object({
  query: z.string().min(1),
  maxResults: z.number().int().min(1).max(10).default(5),
});

const WebFetchInput = z.object({ url: z.url() });

// How many searches in a row may return nothing before the run takes web search to be down.
const emptySearchesToGiveUp = 3;

const toolSpec = (name: string, description: string, input: z.ZodType) => ({
  name,
  description,
  inputSchema: z.toJSONSchema(input, { io: "input" }) as Record<string, unknown>,
});

function parseInput<T>(schema: z.ZodType<T>, input: unknown): T {
  const parsed = schema.safeParse(input);
  if (!parsed.success) throw new Error(`Invalid input:\n${z.prettifyError(parsed.error)}`);
  return parsed.data;
}

// web_search and web_fetch, backed by the Research Run's search provider and page fetcher.
// Every hit and page they return is kept on the run. After several empty searches in a row web search is likely
// down, so the run records one Issue and the agent is told to stop searching; a search with hits starts the count over.
export function webTools(
  deps: { search: SearchProvider; fetcher: PageFetcher },
  run: Pick<RunState, "fetchedPages" | "searchHits" | "issues">,
): WebTool[] {
  let emptySearches = 0;
  let issueRecorded = false;
  return [
    {
      ...toolSpec(
        "web_search",
        "Search the web. Returns each hit's title, URL and snippet. A snippet is not Evidence until you fetch its page.",
        WebSearchInput,
      ),
      async run(input) {
        const { query, maxResults } = parseInput(WebSearchInput, input);
        const hits = await deps.search.search(query, { maxResults });
        run.searchHits.push(...hits);
        const summary = `${hits.length} ${hits.length === 1 ? "hit" : "hits"}`;
        if (hits.length === 0) {
          emptySearches++;
          if (emptySearches < emptySearchesToGiveUp) return { output: `No results for "${query}".`, summary };
          const issue = `Web search returned nothing for the last ${emptySearches} searches; SearXNG may be rate-limited.`;
          if (!issueRecorded) {
            run.issues.push(issue);
            issueRecorded = true;
          }
          return {
            output: `No results for "${query}". ${issue} Stop searching and work with what you have.`,
            summary,
          };
        }
        emptySearches = 0;
        return { output: hits.map((hit) => `${hit.title}\n${hit.url}\n${hit.snippet}`).join("\n\n"), summary };
      },
    },
    {
      ...toolSpec("web_fetch", "Fetch a web page and read its cleaned text.", WebFetchInput),
      async run(input) {
        const { url } = parseInput(WebFetchInput, input);
        const page = await deps.fetcher.fetchPage(url);
        run.fetchedPages.push(page);
        const header = [`URL: ${page.url}`, `Title: ${page.title ?? "(none)"}`];
        if (page.truncated) header.push("The text was truncated; the rest of the page is not shown.");
        const summary = [`"${page.title ?? "(no title)"}"`, `${page.text.length} chars`];
        if (page.truncated) summary.push("truncated");
        return { output: `${header.join("\n")}\n\n${page.text}`, summary: summary.join(", ") };
      },
    },
  ];
}
