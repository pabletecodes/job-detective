# Collect with code, reason with the agent

A Research Run is a fixed workflow with one agentic Task in the middle: identifying the Employer, running the Sources and verifying Contacts are plain code, and the LLM only merges Findings, fills gaps with web search/fetch and writes the Report. Code-driven collection is predictable, cheap, cacheable and testable; giving the agent fewer tools also makes it err less, especially with local models.

## Considered Options

- **Fully agentic** (the agent decides which sites to visit and does all collection through tools): simpler to start, but non-deterministic, hard to test and expensive per run.

## Consequences

Adding a new place to look for information means adding a Source module; the agent, the prompt and the Report contract do not change.
