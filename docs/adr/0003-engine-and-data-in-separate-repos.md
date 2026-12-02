# Public engine, private data

The agent lives in a public MIT-licensed repo and ships a reusable GitHub Action with no trigger of its own. The job seeker's Profile, Reports and Traces live in a separate private repo, whose `workflow_dispatch` workflow calls that Action with `uses:`. This keeps personal data and the names of real people out of the public repo while still letting the engine be shared and written about.

## Considered Options

- **One private repo**: simpler, but the engine can't be published or reused.
- **One public repo with gitignored data**: one slip publishes real people's names, and it gives no place to run the Action against stored data.
