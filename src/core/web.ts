// Web search and fetch: for the Sources now, and for the agent's tools and domain discovery later.
// Both throw an Error whose message says what went wrong, for the caller to turn into an Issue.

export type SearchHit = { title: string; url: string; snippet: string };

export interface SearchProvider {
  search(query: string, options: { maxResults: number }): Promise<SearchHit[]>;
}

// A page cleaned to readable text. `truncated` says whether text was cut to fit a local model's context.
export type FetchedPage = { url: string; title: string | null; text: string; truncated: boolean };

export interface PageFetcher {
  fetchPage(url: string): Promise<FetchedPage>;
}
