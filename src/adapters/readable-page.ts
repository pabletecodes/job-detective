import { isProbablyReaderable, Readability } from "@mozilla/readability";
import { JSDOM, VirtualConsole } from "jsdom";
import type { FetchedPage, PageFetcher } from "../core/web.js";
import { describeFetchError } from "./http.js";

// Says who is fetching: some sites refuse requests that carry no user agent.
const userAgent = "Mozilla/5.0 (compatible; JobDetective/0.1; +https://github.com/pabletecodes/job-detective)";

const blocks = "address, article, aside, blockquote, dd, div, dl, dt, figcaption, figure, footer, h1, h2, h3, h4, h5, h6, header, li, main, nav, ol, p, pre, section, table, td, th, tr, ul";

// Never part of a page's readable text when Readability doesn't apply.
const chrome = "script, style, noscript, template, svg, iframe, nav, header, footer, [role=dialog]";

// About 8k characters, so a page fits a local model's context.
const maxChars = 8_000;

// A PageFetcher that cleans HTML to readable text with Readability over jsdom.
export function readablePageFetcher({
  fetch = globalThis.fetch,
}: { fetch?: typeof globalThis.fetch } = {}): PageFetcher {
  return {
    async fetchPage(url) {
      const fail = (why: string) => new Error(`Fetching ${url} failed: ${why}`);

      let response: Response;
      try {
        response = await fetch(url, {
          headers: { "user-agent": userAgent, accept: "text/html, text/plain;q=0.9" },
          signal: AbortSignal.timeout(15_000),
        });
      } catch (error) {
        throw fail(describeFetchError(error));
      }
      const status = `${response.status} ${response.statusText}`.trim();
      if (response.status === 401 || response.status === 403 || response.status === 429) throw fail(`blocked (${status})`);
      if (!response.ok) throw fail(`the site answered ${status}`);

      const finalUrl = response.url || url;
      const type = response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() || "text/html";
      let body: string;
      try {
        body = await response.text();
      } catch (error) {
        throw fail(describeFetchError(error));
      }
      if (type === "text/plain") return { url: finalUrl, title: null, ...truncate(collapse(body)) };
      if (type !== "text/html" && type !== "application/xhtml+xml") throw fail(`it is ${type}, not HTML or text`);

      const dom = new JSDOM(body, { url: finalUrl, virtualConsole: new VirtualConsole() });
      const { title, text } = readable(dom.window.document);
      return { url: finalUrl, title, ...truncate(text) };
    },
  };
}

// Readability for articles. Anything else, such as a team page, where it would keep only a part,
// is the whole body without its scripts, navigation or footer.
function readable(document: Document): Pick<FetchedPage, "title" | "text"> {
  const article = isProbablyReaderable(document) ? new Readability(document.cloneNode(true) as Document).parse() : null;
  if (!article) {
    for (const element of document.body.querySelectorAll(chrome)) element.remove();
    return { title: document.title.trim() || null, text: textOf(document.body) };
  }
  const text = textOf(JSDOM.fragment(article.content ?? ""));
  // Readability takes the byline out of the content, but the author is often a Contact.
  return { title: article.title || null, text: article.byline ? `${article.byline.trim()}\n${text}` : text };
}

// The text of a DOM tree with each block element on lines of its own, and whitespace collapsed.
function textOf(root: ParentNode & Node): string {
  for (const br of root.querySelectorAll("br")) br.replaceWith("\n");
  for (const block of root.querySelectorAll(blocks)) {
    block.before("\n");
    block.after("\n");
  }
  return collapse(root.textContent ?? "");
}

// Whitespace collapsed to single spaces, with no blank lines.
function collapse(text: string): string {
  return text
    .replace(/[^\S\n]+/g, " ")
    .replace(/ ?\n ?/g, "\n")
    .replace(/\n{2,}/g, "\n")
    .trim();
}

// Text cut to maxChars at a word boundary, ending in "…" when it was cut.
function truncate(text: string): Pick<FetchedPage, "text" | "truncated"> {
  if (text.length <= maxChars) return { text, truncated: false };
  const cut = text.slice(0, maxChars);
  const lastSpace = cut.search(/\s\S*$/);
  return { text: `${(lastSpace > 0 ? cut.slice(0, lastSpace) : cut.slice(0, -1)).trimEnd()}…`, truncated: true };
}
