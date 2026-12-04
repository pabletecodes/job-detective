# job-detective

Researches a Job Posting into a Report: the role, the company, the people worth contacting and how to reach them. See [`GLOSSARY.md`](GLOSSARY.md) for the vocabulary, [`docs/adr/`](docs/adr) for the decisions behind it and [`CODING_STANDARDS.md`](CODING_STANDARDS.md) for how code is written.

## Development

Node 22 or later.

```sh
npm install
npm test           # vitest
npm run typecheck  # tsc, for src/, test/ and ui/
```

`npm run searxng:start` runs SearXNG for web search in Docker at `http://localhost:8080`, with the settings in `searxng/settings.yml`. `npm run searxng:stop` stops it.

SearXNG's defaults search the web with DuckDuckGo and Google CSE only. Google CSE answers `too many requests` from the start, and DuckDuckGo starts answering with a CAPTCHA after a few searches, so a Research Run's later searches come back empty. `searxng/settings.yml` turns on Brave, Yahoo and Yandex as well. Brave rate-limits after about ten searches in a row, but Yahoo and Yandex keep answering. If searches still come back empty, `docker compose logs searxng` names each engine that failed and why (`CAPTCHA`, `too many requests`, `access denied`), and so does the `unresponsive_engines` field of a JSON search. Restart SearXNG after changing its settings. If web search still stops answering partway through a run, the run records an Issue saying so, and the agent is told to stop searching.

TypeScript runs directly with [tsx](https://tsx.is): `npx tsx <file.ts>`.

- `src/core`: the engine and its contract (`src/core/contract.ts`, zod schemas for everything that goes into and comes out of a Research Run). It takes everything as parameters and never imports from outside `src/core`.
- `src/adapters`: implementations of the core's interfaces over outside libraries, such as the `LLMClient` over the Vercel AI SDK, the `SearchProvider` over SearXNG and the `PageFetcher` over Readability and jsdom. One folder per interface (`llm/`, `search/`, `page-fetcher/`), each file named after the implementation it holds; `http.ts` is a helper the HTTP adapters share.
- `src/wiring`: builds the pieces of a Research Run's context from settings (`LLM_MODEL`, `LLM_BASE_URL`, `ANTHROPIC_API_KEY`, `SEARXNG_URL`, `SOURCES`), for any entry point. Only the wiring reads them.
- `src/cli`: the `research` command.
- `ui`: the local web app, a Next.js project started with `npm run ui` (see [`ui/README.md`](ui/README.md)). Like the CLI, the core never imports from it.
- `test/fixtures`: example Research Results, Findings and Trace events that validate against the contract, for reuse in tests, and recorded SearXNG responses and HTML pages in `test/fixtures/web`.

## Licence

[MIT](LICENSE)
