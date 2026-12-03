import { isProbablyReaderable, Readability } from "@mozilla/readability";
import { JSDOM, VirtualConsole } from "jsdom";
import type { FetchedPage, PageFetcher } from "../../core/web.js";
import { describeFetchError, fetchOrFail, statusOf } from "../http.js";

// Says who is fetching: some sites refuse requests that carry no user agent.
const userAgent = "Mozilla/5.0 (compatible; JobDetective/0.1; +https://github.com/pabletecodes/job-detective)";

const blockElements = "address, article, aside, blockquote, dd, div, dl, dt, figcaption, figure, footer, h1, h2, h3, h4, h5, h6, header, li, main, nav, ol, p, pre, section, table, td, th, tr, ul";

// Never part of a page's readable text when Readability doesn't apply. Headers and footers count
// only outside the page's main content.
const nonContent = "script, style, noscript, template, svg, iframe, nav, header, footer, [role=dialog]";

// About 8k characters, so a page fits a local model's context.
const maxChars = 8_000;

const readableTypes = ["text/html", "application/xhtml+xml", "text/plain"];

// A PageFetcher that downloads the page over plain HTTP and cleans it to readable text with Readability over jsdom.
export function httpPageFetcher({
  fetch = globalThis.fetch,
}: { fetch?: typeof globalThis.fetch } = {}): PageFetcher {
  return {
    async fetchPage(url) {
      const fail = (why: string) => new Error(`Fetching ${url} failed: ${why}`);

      const headers = { "user-agent": userAgent, accept: "text/html, text/plain;q=0.9" };
      const response = await fetchOrFail(fetch, url, { headers }, fail);
      if ([401, 403, 429].includes(response.status)) throw fail(`blocked (${statusOf(response)})`);
      if (!response.ok) throw fail(`the site answered ${statusOf(response)}`);

      const contentType = response.headers.get("content-type") ?? "text/html";
      const type = contentType.split(";")[0]!.trim().toLowerCase();
      if (!readableTypes.includes(type)) throw fail(`it is ${type}, not HTML or text`);
      let body: Uint8Array;
      try {
        body = new Uint8Array(await response.arrayBuffer());
      } catch (error) {
        throw fail(describeFetchError(error));
      }

      const finalUrl = response.url || url;
      if (type === "text/plain") return { url: finalUrl, title: null, ...truncate(collapse(decodeText(body, contentType))) };
      // Bytes, not a string, so jsdom reads the page in the encoding its header or <meta charset> names.
      const dom = new JSDOM(body, { url: finalUrl, contentType, virtualConsole: new VirtualConsole() });
      const { title, text } = extractReadable(dom.window.document);
      return { url: finalUrl, title, ...truncate(text) };
    },
  };
}

// Readability for articles. Anything else, such as a team page, where it would keep only a part,
// is the whole body without its scripts, navigation or footer.
function extractReadable(document: Document): Pick<FetchedPage, "title" | "text"> {
  const article = isProbablyReaderable(document) ? new Readability(document.cloneNode(true) as Document).parse() : null;
  if (!article) {
    for (const element of document.body.querySelectorAll(nonContent)) {
      if (!element.matches("header, footer") || !element.closest("main, article")) element.remove();
    }
    return { title: document.title.trim() || null, text: textOf(document.body) };
  }
  const text = textOf(JSDOM.fragment(article.content ?? ""));
  // Readability takes the byline out of the content, but the author is often a Contact.
  return { title: article.title || null, text: article.byline ? `${article.byline.trim()}\n${text}` : text };
}

function decodeText(body: Uint8Array, contentType: string): string {
  const charset = /charset="?([^";\s]+)/i.exec(contentType)?.[1] ?? "utf-8";
  try {
    return new TextDecoder(charset).decode(body);
  } catch {
    return new TextDecoder().decode(body);
  }
}

// The text of a DOM tree with each block element on lines of its own, and whitespace collapsed.
function textOf(root: ParentNode & Node): string {
  for (const br of root.querySelectorAll("br")) br.replaceWith("\n");
  for (const block of root.querySelectorAll(blockElements)) {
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
