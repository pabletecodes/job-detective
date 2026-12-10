# Coding standards

## Names

### A file is named after what it holds

A file's name says what's inside it. It is not named after a library it uses or a step inside it. Keep the file's name and its main export in step.

- Yes: `page-fetcher/http-page-fetcher.ts`, exporting `httpPageFetcher`, a `PageFetcher` that downloads pages over plain HTTP.
- No: `page-fetcher/readability.ts`. It names a library the file uses, not what the file is.

### A function is named after what it does

A function's name says what calling it does: a verb phrase, or the value it returns tied to what it is worked out from. A bare noun reads as a value, not a call, and a library's name says nothing about the work.

- Yes: `formatDate`, `readProfile`, `decideStatus`. Verb phrases.
- Yes: `costOf`, `jobIdFor`, `formFromRun`. The value, tied to its input.
- Yes: `mergeClassNames`, which joins class names, letting later Tailwind classes override earlier ones.
- No: `tailwindClasses`. It reads like a list of classes and names the library it works with, not the merge it does.

## Layout

### One particular implementation of a core abstraction is an adapter

When the core defines an abstraction that has, or could have, several implementations, the core holds the abstraction and each implementation that knows one particular service or library lives in `src/adapters/`. `src/wiring/` picks the implementations and hands them to the core, which never imports an adapter.

- Yes: `core/ats.ts` defines `Ats`; `adapters/ats/ashby.ts` knows Ashby's API; `wiring/ats.ts` lists the supported ATSs and passes them in through `ResearchContext`.
- Yes: `core/sources/ats.ts` stays in the core. It is a `Source`, but it only works over the ATSs the wiring builds it with, and knows no ATS in particular.
- No: `core/ats/ashby.ts`. The core would name Ashby, and adding Greenhouse would mean changing the core.
