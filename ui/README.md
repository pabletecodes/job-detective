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
