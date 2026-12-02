# Adapters

Everything that touches the outside world: reading env, building the `LLMClient`, search and fetch, and the CLI. Adapters import from `src/core`; the core never imports from here.
