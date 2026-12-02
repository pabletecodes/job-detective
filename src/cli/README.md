# CLI

The `research` command: parses its arguments, builds the context with `src/wiring` and prints one line per Trace event. The core never imports from here.

## Running the CLI

```sh
LLM_MODEL=fake:test/fixtures/llm-replies.submit-report.json \
  npm run research -- https://jobs.ashbyhq.com/acme-payments/1234 \
  --profile test/fixtures/profile.txt --page-text test/fixtures/job-posting.txt
```

- `LLM_MODEL`: `provider:model`. Only `fake:<recorded replies file>` exists so far; it replays recorded LLM replies with no network access or cost.
- `SOURCES`: comma-separated Source ids. None are registered yet.

The Research Result is written to `./out/<jobId>.json`.
