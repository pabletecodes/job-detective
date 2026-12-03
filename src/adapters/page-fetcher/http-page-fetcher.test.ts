import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { httpPageFetcher } from "./http-page-fetcher.js";
import { fetchUntilAborted } from "../../../test/fakes/fetch-until-aborted.js";

const fixtures = resolve(import.meta.dirname, "../../../test/fixtures/web");
const recorded = (file: string) => readFile(resolve(fixtures, file), "utf8");

const html = (body: string, headers: Record<string, string> = {}) =>
  new Response(body, { headers: { "content-type": "text/html; charset=utf-8", ...headers } });

// A fetch that answers every request with the given response.
const answering =
  (respond: () => Response | Promise<Response>): typeof globalThis.fetch =>
  async () =>
    respond();

describe("httpPageFetcher", () => {
  it("stops fetching, saying so, when the signal it is given aborts", async () => {
    const controller = new AbortController();

    const page = httpPageFetcher({ fetch: fetchUntilAborted }).fetchPage("https://acmepayments.example/about", {
      signal: controller.signal,
    });
    controller.abort(new Error("The companySite Source ran out of time"));

    await expect(page).rejects.toThrow(/acmepayments\.example\/about.*it was aborted/);
  });

  it("returns a page's main content as readable text, without its scripts, navigation or footer", async () => {
    const page = await recorded("acme-blog-post.html");
    const fetcher = httpPageFetcher({ fetch: answering(() => html(page)) });

    const fetched = await fetcher.fetchPage("https://acmepayments.example/blog/settlement-event-log");

    expect(fetched.url).toBe("https://acmepayments.example/blog/settlement-event-log");
    expect(fetched.title).toBe("Moving settlement to an event log");
    expect(fetched.truncated).toBe(false);
    expect(fetched.text).toContain("By Lucía Romero, Head of Payments Platform");
    expect(fetched.text).toContain(
      "This spring the Payments Platform team replaced that batch with an append-only event log.",
    );
    expect(fetched.text).toContain("We are hiring a Senior Backend Engineer to join the team in Madrid.");
    // Paragraphs and list items stay on lines of their own.
    expect(fetched.text).toMatch(/\nWhy an event log\n/);
    expect(fetched.text).toMatch(/\nCorrections are new events, never edits\.\n/);
    expect(fetched.text).not.toMatch(/dataLayer|cookies|Pricing|Calle de Alcalá/);
    expect(fetched.text).not.toMatch(/[ \t]{2,}|\n{3,}/);
  });

  it("keeps every person on a page that isn't an article, such as a team page", async () => {
    const page = await recorded("acme-team.html");
    const fetcher = httpPageFetcher({ fetch: answering(() => html(page)) });

    const fetched = await fetcher.fetchPage("https://acmepayments.example/equipo");

    expect(fetched.title).toBe("Equipo · Acme Payments");
    expect(fetched.text).toBe(
      ["Nuestro equipo", "Lucía Romero", "Head of Payments Platform", "Javier Ortega", "Staff Engineer", "Marta Gil", "Talent Partner"].join(
        "\n",
      ),
    );
  });

  it("cuts a long page's text to about 8k characters, at a word boundary, and says so", async () => {
    const page = await recorded("acme-blog-post.html");
    const paragraph = "<p>Settlement is a projection we can rebuild at any time from the log.</p>";
    const long = page.replace("</article>", `${paragraph.repeat(300)}</article>`);
    const fetcher = httpPageFetcher({ fetch: answering(() => html(long)) });

    const fetched = await fetcher.fetchPage("https://acmepayments.example/blog/settlement-event-log");

    expect(fetched.truncated).toBe(true);
    expect(fetched.text.length).toBeGreaterThan(7_500);
    expect(fetched.text.length).toBeLessThanOrEqual(8_000);
    expect(fetched.text).toMatch(/^By Lucía Romero/);
    expect(fetched.text).toMatch(/\S…$/);
    expect("Settlement is a projection we can rebuild at any time from the log.".split(" ")).toContain(
      fetched.text.slice(0, -1).split(/\s/).at(-1),
    );
  });

  it.each([
    ["its content-type header", { "content-type": "text/html; charset=windows-1252" }, ""],
    ["a meta tag", { "content-type": "text/html" }, '<meta charset="windows-1252">'],
  ])("reads a page in the encoding %s names", async (_case, headers, meta) => {
    const page = `<html><head>${meta}<title>Equipo</title></head><body><h3>Lucía Romero</h3><p>Diseño de pagos</p></body></html>`;
    const fetcher = httpPageFetcher({ fetch: answering(() => new Response(Buffer.from(page, "latin1"), { headers })) });

    const fetched = await fetcher.fetchPage("https://acmepayments.example/equipo");

    expect(fetched.text).toBe("Lucía Romero\nDiseño de pagos");
  });

  it("returns plain text pages as they are", async () => {
    const fetcher = httpPageFetcher({
      fetch: answering(() => new Response("Acme Payments\n\nWe build payments.", { headers: { "content-type": "text/plain" } })),
    });

    const fetched = await fetcher.fetchPage("https://acmepayments.example/humans.txt");

    expect(fetched).toEqual({
      url: "https://acmepayments.example/humans.txt",
      title: null,
      text: "Acme Payments\nWe build payments.",
      truncated: false,
    });
  });

  it.each([
    ["the site blocks it", () => new Response("Access denied", { status: 403, statusText: "Forbidden" }), /blocked \(403 Forbidden\)/],
    ["the site rate-limits it", () => new Response("", { status: 429, statusText: "Too Many Requests" }), /blocked \(429 Too Many Requests\)/],
    ["the page doesn't exist", () => new Response("", { status: 404, statusText: "Not Found" }), /answered 404 Not Found/],
    [
      "it isn't a web page",
      () => new Response(new Uint8Array([37, 80, 68, 70]), { headers: { "content-type": "application/pdf" } }),
      /application\/pdf, not HTML or text/,
    ],
    [
      "the site can't be reached",
      () => {
        throw new TypeError("fetch failed", { cause: new Error("getaddrinfo ENOTFOUND acmepayments.example") });
      },
      /ENOTFOUND/,
    ],
    [
      "the site takes too long",
      () => {
        throw new DOMException("The operation was aborted due to timeout", "TimeoutError");
      },
      /timed out/,
    ],
  ])("throws an Error saying what went wrong when %s", async (_case, respond, message) => {
    const fetcher = httpPageFetcher({ fetch: answering(respond) });

    const fetching = fetcher.fetchPage("https://acmepayments.example/about");

    await expect(fetching).rejects.toThrow(/Fetching https:\/\/acmepayments\.example\/about failed/);
    await expect(fetching).rejects.toThrow(message);
  });
});
