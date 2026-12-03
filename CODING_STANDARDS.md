# Coding standards

## Names

### A file is named after what it holds

A file's name says what's inside it. It is not named after a library it uses or a step inside it. Keep the file's name and its main export in step.

- Yes: `page-fetcher/http-page-fetcher.ts`, exporting `httpPageFetcher`, a `PageFetcher` that downloads pages over plain HTTP.
- No: `page-fetcher/readability.ts`. It names a library the file uses, not what the file is.
