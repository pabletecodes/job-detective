// Web search, fetch and JSON over HTTP: for the Sources, the agent's tools and finding the Employer.
// Each throws an Error whose message says what went wrong, for the caller to turn into an Issue.

// Stops a request still in flight when the signal aborts, such as when a Source runs out of time.
export type RequestOptions = { signal?: AbortSignal };

export type SearchHit = { title: string; url: string; snippet: string };

export interface SearchProvider {
  search(query: string, options: { maxResults: number } & RequestOptions): Promise<SearchHit[]>;
}

// A page cleaned to readable text. `truncated` says whether text was cut to fit a local model's context.
export type FetchedPage = { url: string; title: string | null; text: string; truncated: boolean };

export interface PageFetcher {
  fetchPage(url: string, options?: RequestOptions): Promise<FetchedPage>;
}

// JSON from an HTTP API, such as an ATS's public job board. Answers other than 2xx JSON throw.
export interface JsonClient {
  getJson(url: string, options?: RequestOptions): Promise<unknown>;
  postJson(url: string, body: unknown, options?: RequestOptions): Promise<unknown>;
}
