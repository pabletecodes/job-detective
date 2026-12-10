# The local UI

A Next.js app for starting, listing and re-running Research Runs on this machine. See ADR 0005.

## Start it

```sh
npm run ui
```

This starts SearXNG through Docker Compose, builds the app and serves it on <http://127.0.0.1:3000>, bound to localhost only. It needs Docker running, because Research Runs search the web through SearXNG.

While working on the UI itself, run:

```sh
npm run ui:dev
```

This runs `next dev` with hot reload. It doesn't start SearXNG; run `npm run searxng:start` first if you need web search.

## Settings

The UI reads the same `.env` at the repo root as the research command (`cp .env.example .env`), plus `DATA_DIR`: a local clone of your private data repo, where the Profile, Opportunities and Research Runs are kept as plain files. Without `DATA_DIR`, every API request answers with an error saying so. API keys stay in `.env`; the data repo holds no secrets.

## The pages

- `/`: the Opportunities, newest first, with each one's latest Research Run's state and date. It refetches about every 3 seconds while a Research Run is Running, and warns when web search is unreachable. "New opportunity" opens the modal: the URL, the posting's text (needed unless the URL is an Ashby posting) and Extra Context.
- `/opportunities/:id`: one Research Run's Report, the latest unless another is picked. One line above it holds that run's state, its start date (which picks another run), its details behind an info icon, and Re-run, which opens the same modal pre-filled with that run's input.
- `/profile`: one text box that saves the Profile.

The pages are client components that call the JSON API through `lib/research-api-client.ts`, with TanStack Query.

## The JSON API

Route handlers in `app/api/` only parse the request with zod, call a function in `service/` and shape the response. Errors answer `{ error }`: 400 for a bad request, 500 for a missing setting or anything else.

| Method and path                 | Body                                  | Answers                                                                                          |
| ------------------------------- | ------------------------------------- | ------------------------------------------------------------------------------------------------ |
| `GET /api/opportunities`        |                                       | Every Opportunity, newest first, with its latest Research Run's state, company, role and date.    |
| `POST /api/opportunities`       | `{ url, pageText?, extraContext? }`   | 201 `started`, 200 `exists` with the URL's Opportunity, or 409 `profile-needed`.                  |
| `GET /api/opportunities/:id`    |                                       | The Opportunity with all its Research Runs, newest first, or 404.                                |
| `POST /api/opportunities/:id/runs` | `{ pageText?, extraContext? }`     | A re-run with the current Profile: 201 `started`, 404 `not-found` or 409 `profile-needed`.        |
| `GET /api/profile`              |                                       | `{ profile }`, `null` when there is none yet.                                                     |
| `PUT /api/profile`              | `{ profile }`                         | `{ profile }` as saved.                                                                           |
| `GET /api/health`               |                                       | `{ reachable: true }`, or `{ reachable: false, reason }` when web search is unreachable.          |
