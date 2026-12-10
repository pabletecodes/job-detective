# CLI

The `research` command: parses its arguments, builds the context with `src/wiring` and prints one line per Trace event. The core never imports from here.

## Running the CLI

Put your settings in a `.env` file once (`cp .env.example .env`), then:

```sh
npm run research -- https://jobs.ashbyhq.com/acme-payments/1234 \
  --profile test/fixtures/profile.txt --page-text test/fixtures/job-posting.txt
```

An Ashby posting URL (`https://jobs.ashbyhq.com/<board>/<posting>`) is enough on its own: the company, role, team and domain come from Ashby's public API. Any other URL needs `--page-text`, the posting's text pasted into a file. When Ashby can't be read, the run falls back to `--page-text` with an Issue.

The settings below are read from the environment first, then from `.env` in the working directory, so `LLM_MODEL=… npm run research -- …` still overrides the file for one run. `.env` is not committed: it holds your API key.

- `LLM_MODEL`: `provider:model`, one of:
  - `anthropic:<model>`, such as `anthropic:claude-opus-5-5`. Needs `ANTHROPIC_API_KEY`.
  - `ollama:<model>`, such as `ollama:qwen3:8b`, with a tool-calling model. Talks to `http://localhost:11434/v1` unless `LLM_BASE_URL` says otherwise.
  - `openai-compatible:<model>`, for any server with an OpenAI-compatible chat completions API at `LLM_BASE_URL`.
  - `fake:<recorded replies file>`, such as `fake:test/fixtures/llm-replies.submit-report.json`. Replays recorded LLM replies with no network access or cost.
- `SEARXNG_URL`: the SearXNG instance used for web search, `http://localhost:8080` by default. `npm run searxng:start` runs one there. Any other instance needs JSON output turned on: add `json` to `search.formats` in its `settings.yml`.
- `SOURCES`: comma-separated Source ids, such as `ats`. Unset, every Source is in use.

The Research Result is written to `./out/<jobId>.json`, and as a page to read in a browser to `./out/<jobId>.html`, which opens in the default browser when the run ends. Its `meta` records the tokens, the cost and the duration of the run. The cost comes from the pricing table in `src/core/pricing.ts`: `ollama:` and `fake:` cost $0, and a model missing from the table (including every `openai-compatible:` model) has `costUsd: null`.
