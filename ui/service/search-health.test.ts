import { createServer, type RequestListener, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterEach, expect, it } from "vitest";
import { searchHealth } from "./search-health";

const servers: Server[] = [];

afterEach(async () => {
  for (const server of servers.splice(0)) {
    server.closeAllConnections();
    await new Promise((done) => server.close(done));
  }
});

// A local HTTP server answering with `handler`, and the SEARXNG_URL that points at it.
async function serve(handler: RequestListener): Promise<string> {
  const server = createServer(handler);
  servers.push(server);
  await new Promise<void>((listening) => server.listen(0, "127.0.0.1", listening));
  return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
}

// A port nothing listens on: one a server had, freed again.
async function freePort(): Promise<string> {
  const server = createServer();
  await new Promise<void>((listening) => server.listen(0, "127.0.0.1", listening));
  const { port } = server.address() as AddressInfo;
  await new Promise((done) => server.close(done));
  return `http://127.0.0.1:${port}`;
}

it("says search is reachable when SearXNG answers", async () => {
  const url = await serve((_req, res) => res.end("OK"));

  expect(await searchHealth({ SEARXNG_URL: url })).toEqual({ reachable: true });
});

it("says search is unreachable, and why, when nothing listens on the port", async () => {
  const url = await freePort();

  const health = await searchHealth({ SEARXNG_URL: url });

  expect(health).toEqual({ reachable: false, reason: expect.stringContaining(url) });
});

it("says search is unreachable within the timeout when SearXNG hangs", async () => {
  const url = await serve(() => {});
  const started = Date.now();

  const health = await searchHealth({ SEARXNG_URL: url }, { timeoutMs: 200 });

  expect(Date.now() - started).toBeLessThan(2_000);
  expect(health).toEqual({ reachable: false, reason: expect.stringContaining("timed out") });
});

it("says search is unreachable when SearXNG answers with an error", async () => {
  const url = await serve((_req, res) => {
    res.statusCode = 500;
    res.end();
  });

  expect(await searchHealth({ SEARXNG_URL: url })).toEqual({ reachable: false, reason: expect.stringContaining("500") });
});
