import type { Report, ResearchResult } from "../core/contract.js";

type Contact = Report["people"][number];

// A Research Result as one self-contained HTML page, for reading the Report in a browser.
export function resultPage(result: ResearchResult): string {
  const { report } = result;
  const title = report ? `${report.role.title} at ${report.company.name}` : `Research failed: ${result.meta.jobId}`;
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title>
<style>${styles}</style>
</head>
<body>
<main>
<header class="hero">
  <div class="hero-top">
    <div class="eyebrow">Research Result ${runDetails(result.meta)}</div>
    <span class="status status-${result.status}">${statusLabel[result.status]}</span>
  </div>
  <h1>${escape(report ? report.role.title : "No Report was produced")}</h1>
  ${report ? roleHeader(report) : ""}
</header>
${issues(result.issues)}
${report ? reportSections(report) : ""}
</main>
<script>
document.querySelectorAll("[data-copy]").forEach((button) => {
  button.addEventListener("click", async () => {
    await navigator.clipboard.writeText(document.getElementById(button.dataset.copy).innerText);
    button.textContent = "Copied ✓";
    setTimeout(() => (button.textContent = "Copy"), 1500);
  });
});
const runInfo = document.querySelector(".run-info");
document.addEventListener("click", (event) => { if (!runInfo.contains(event.target)) runInfo.open = false; });
document.addEventListener("keydown", (event) => { if (event.key === "Escape") runInfo.open = false; });
</script>
</body>
</html>
`;
}

const statusLabel: Record<ResearchResult["status"], string> = { ok: "Ok", partial: "Partial", failed: "Failed" };

const workModeLabel: Record<NonNullable<Report["role"]["workMode"]>, string> = {
  remote: "Remote",
  hybrid: "Hybrid",
  onsite: "On-site",
};

const kindLabel: Record<Contact["kind"], string> = {
  hiring_manager: "Hiring manager",
  team_lead: "Team lead",
  team_member: "Team member",
  recruiter: "Recruiter",
  other: "Other",
};

const confidenceDots: Record<Contact["confidence"], string> = { high: "●●●", medium: "●●○", low: "●○○" };

function roleHeader({ role, company, links }: Report): string {
  const posting = links.find((l) => l.label === "Job Posting");
  const name = company.website ? link(company.website, company.name) : escape(company.name);
  return `<p class="company">at ${name}${role.team ? ` <span class="muted">· ${escape(role.team)}</span>` : ""}</p>
  ${facts([
    ["Location", role.location],
    ["Work mode", role.workMode && workModeLabel[role.workMode]],
    ["Salary", role.salary],
  ])}
  <div class="actions">
    ${posting ? link(posting.url, "View the Job Posting ↗", "button") : ""}
    ${links
      .filter((l) => l !== posting)
      .map((l) => link(l.url, `${l.label} ↗`, "pill"))
      .join("")}
  </div>`;
}

function issues(list: string[]): string {
  if (list.length === 0) return "";
  return `<aside class="issues">
  <h2>⚠ ${list.length === 1 ? "1 Issue" : `${list.length} Issues`}</h2>
  <ul>${list.map((i) => `<li>${escape(i)}</li>`).join("")}</ul>
</aside>`;
}

function reportSections(report: Report): string {
  return [
    company(report.company),
    role(report.role),
    contacts(report.people, report.outreach.firstContact),
    outreach(report.outreach, report.people),
  ].join("\n");
}

function company({ name, website, what, stage, size, stack, news, sources }: Report["company"]): string {
  return section(
    "Company",
    `<p class="lead"><strong>${escape(name)}</strong>: ${escape(what)}</p>
  ${facts([
    ["Stage", stage],
    ["Size", size === undefined ? undefined : `${size.toLocaleString("en")} people`],
    ["Website", website && new URL(website).hostname],
  ])}
  ${stack.length > 0 ? `<h3>Stack</h3>${chips(stack)}` : ""}
  ${
    news.length > 0
      ? `<h3>News</h3><ul class="news">${news.map((n) => `<li>${escape(n.text)} ${link(n.sourceUrl, "Source ↗", "subtle")}</li>`).join("")}</ul>`
      : ""
  }
  ${
    sources.length > 0
      ? `<details><summary>Sources (${sources.length})</summary><ul class="sources">${sources.map((s) => `<li>${link(s, s)}</li>`).join("")}</ul></details>`
      : ""
  }`,
  );
}

function role({ summary, mustHaves, niceToHaves, redFlags }: Report["role"]): string {
  return section(
    "Role",
    `<p class="lead">${escape(summary)}</p>
  <div class="columns">
    <div><h3>Must-haves</h3>${checklist(mustHaves, "must")}</div>
    <div><h3>Nice-to-haves</h3>${checklist(niceToHaves, "nice")}</div>
  </div>
  ${redFlags.length > 0 ? `<div class="red-flags"><h3>⚠ Red flags</h3><ul>${redFlags.map((f) => `<li>${escape(f)}</li>`).join("")}</ul></div>` : ""}`,
  );
}

function contacts(people: Contact[], firstContact: string | undefined): string {
  const body =
    people.length === 0
      ? `<p class="muted">No Contacts were found.</p>`
      : `<div class="cards">${people.map((p) => contact(p, p.name === firstContact)).join("")}</div>`;
  return section("Contacts", body, people.length);
}

function contact(person: Contact, writeFirst: boolean): string {
  const verification = person.verification
    ? `<span class="badge badge-${person.verification}">${person.verification === "verified" ? "✓ Verified" : "Unverified"}</span>`
    : "";
  return `<article class="card${writeFirst ? " card-first" : ""}">
  <div class="card-head">
    ${avatar(person.name)}
    <div>
      <h3>${escape(person.name)}</h3>
      <p class="muted">${escape(person.role)}</p>
    </div>
  </div>
  <div class="badges">
    ${writeFirst ? `<span class="badge badge-first">Write first</span>` : ""}
    <span class="badge">${kindLabel[person.kind]}</span>
    ${verification}
    <span class="badge" title="${person.confidence} confidence"><span class="dots">${confidenceDots[person.confidence]}</span> ${person.confidence}</span>
  </div>
  <p>${escape(person.whyRelevant)}</p>
  ${person.hook ? `<p class="hook"><strong>Hook</strong>${escape(person.hook)}</p>` : ""}
  ${
    person.profiles.length > 0
      ? `<div class="profiles">${person.profiles.map((p) => link(p.url, `${capitalise(p.network)} ↗`, "pill")).join("")}</div>`
      : ""
  }
  ${
    person.evidence.length > 0
      ? `<details><summary>Evidence (${person.evidence.length})</summary><ul class="evidence">${person.evidence
          .map(
            (e) =>
              `<li>${link(e.url, e.source)} <span class="muted">· ${e.fetched ? "page read" : "search snippet only"}</span>${
                e.snippet ? `<blockquote>${escape(e.snippet)}</blockquote>` : ""
              }</li>`,
          )
          .join("")}</ul></details>`
      : ""
  }
</article>`;
}

function outreach({ firstContact, angle, draftMessage }: Report["outreach"], people: Contact[]): string {
  const first = people.find((p) => p.name === firstContact);
  return section(
    "Outreach",
    `${
      firstContact
        ? `<div class="recipient">${avatar(firstContact)}<div><p class="label">Write first to</p><p><strong>${escape(firstContact)}</strong>${
            first ? ` <span class="muted">· ${escape(first.role)}</span>` : ""
          }</p></div></div>`
        : ""
    }
  <p class="label">Angle</p>
  <p class="lead">${escape(angle)}</p>
  <div class="draft">
    <div class="draft-head"><p class="label">Draft message</p><button type="button" data-copy="draft-message">Copy</button></div>
    <p id="draft-message">${escape(draftMessage)}</p>
  </div>`,
  );
}

const infoIcon = `<svg width="16" height="16" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" aria-hidden="true">
  <circle cx="8" cy="8" r="6.75"/><path d="M8 7.25v4"/><circle cx="8" cy="4.75" r="0.5" fill="currentColor" stroke="none"/></svg>`;

// How the Research Run went, behind an info icon next to the heading.
function runDetails(meta: ResearchResult["meta"]): string {
  return `<details class="run-info">
  <summary aria-label="About this Research Run">${infoIcon}</summary>
  ${facts([
    ["Job", meta.jobId],
    ["Model", meta.model],
    ["Steps", String(meta.steps)],
    ["Tokens", `${meta.inputTokens.toLocaleString("en")} in / ${meta.outputTokens.toLocaleString("en")} out`],
    ["Cost", meta.costUsd === null ? "unknown" : `$${meta.costUsd.toFixed(4)}`],
    ["Duration", `${(meta.durationMs / 1000).toFixed(1)}s`],
    ["Sources", meta.sources.join(", ") || "none"],
  ])}
</details>`;
}

const section = (heading: string, body: string, count?: number) =>
  `<section>
  <h2>${heading}${count ? ` <span class="count">${count}</span>` : ""}</h2>
  ${body}
</section>`;

// Labelled values in a row, leaving out the ones that are missing.
function facts(pairs: [string, string | undefined][]): string {
  const shown = pairs.filter((p): p is [string, string] => Boolean(p[1]));
  if (shown.length === 0) return "";
  return `<dl class="facts">${shown.map(([label, value]) => `<div><dt>${label}</dt><dd>${escape(value)}</dd></div>`).join("")}</dl>`;
}

const chips = (items: string[]) => `<ul class="chips">${items.map((i) => `<li>${escape(i)}</li>`).join("")}</ul>`;

const checklist = (items: string[], kind: "must" | "nice") =>
  items.length === 0
    ? `<p class="muted">None.</p>`
    : `<ul class="checklist checklist-${kind}">${items.map((i) => `<li>${escape(i)}</li>`).join("")}</ul>`;

const avatar = (name: string) => {
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0] ?? "")
    .join("")
    .toUpperCase();
  return `<span class="avatar" style="--hue: ${hue(name)}">${escape(initials)}</span>`;
};

// A stable colour per name, so a Contact's avatar looks the same in every section.
const hue = (name: string) => [...name].reduce((sum, c) => sum + c.charCodeAt(0), 0) % 360;

const capitalise = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

const link = (url: string, text: string, className?: string) =>
  `<a${className ? ` class="${className}"` : ""} href="${escape(url)}" target="_blank" rel="noopener">${escape(text)}</a>`;

const escape = (text: string) =>
  text.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

const styles = `
:root { --bg: #f5f5f2; --card: #fff; --raised: #fafaf8; --text: #1d1d1b; --muted: #6b6b66; --line: #e5e5e0;
  --accent: #2a5bd7; --ok: #1f7a3d; --partial: #a86200; --failed: #b3261e; --chip: #efefeb;
  --shadow: 0 1px 2px rgb(0 0 0 / 0.04), 0 4px 16px rgb(0 0 0 / 0.04); }
@media (prefers-color-scheme: dark) {
  :root { --bg: #141413; --card: #1d1d1b; --raised: #242422; --text: #ececea; --muted: #9a9a94; --line: #32322e;
    --accent: #7fa3ff; --ok: #5fc27f; --partial: #e0a440; --failed: #f07a70; --chip: #2b2b28; --shadow: none; }
}
* { box-sizing: border-box; }
body { margin: 0; background: var(--bg); color: var(--text); font: 16px/1.6 system-ui, -apple-system, "Segoe UI", sans-serif;
  -webkit-font-smoothing: antialiased; }
main { max-width: 860px; margin: 0 auto; padding: 40px 16px 56px; }
a { color: var(--accent); }
p { margin: 8px 0; }
ul { padding-left: 20px; margin: 6px 0; }
h1 { font-size: 2.1rem; line-height: 1.15; letter-spacing: -0.02em; margin: 12px 0 6px; }
h2 { display: flex; align-items: center; gap: 8px; font-size: 1.25rem; letter-spacing: -0.01em; margin: 0 0 14px; }
h3 { font-size: 0.78rem; text-transform: uppercase; letter-spacing: 0.06em; color: var(--muted); margin: 22px 0 8px; }
section, .hero { background: var(--card); border: 1px solid var(--line); border-radius: 16px; padding: 28px; margin-bottom: 20px;
  box-shadow: var(--shadow); }
.muted { color: var(--muted); }
.lead { font-size: 1.08rem; }
.label { margin: 0; font-size: 0.75rem; text-transform: uppercase; letter-spacing: 0.06em; color: var(--muted); }
.count { font-size: 0.8rem; font-weight: 600; color: var(--muted); background: var(--chip); border-radius: 999px; padding: 1px 9px; }

.hero { padding: 32px; border-top: 4px solid var(--accent); }
.hero-top { display: flex; justify-content: space-between; align-items: center; gap: 12px; }
.eyebrow { margin: 0; font-size: 0.78rem; color: var(--muted); text-transform: uppercase; letter-spacing: 0.08em; }
.company { font-size: 1.15rem; margin: 0; }
.company a { text-decoration: none; font-weight: 600; }
.company a:hover { text-decoration: underline; }
.status { font-size: 0.8rem; font-weight: 600; padding: 3px 12px; border-radius: 999px; }
.status-ok { color: var(--ok); background: color-mix(in srgb, var(--ok) 14%, transparent); }
.status-partial { color: var(--partial); background: color-mix(in srgb, var(--partial) 14%, transparent); }
.status-failed { color: var(--failed); background: color-mix(in srgb, var(--failed) 14%, transparent); }
.button { display: inline-block; padding: 9px 18px; border-radius: 10px; background: var(--accent); color: var(--card);
  text-decoration: none; font-weight: 600; font-size: 0.92rem; }
.button:hover { opacity: 0.9; }
.actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.actions a.pill { padding: 8px 14px; border-radius: 10px; }

.facts { display: flex; flex-wrap: wrap; gap: 14px 36px; margin: 20px 0; padding: 16px 0;
  border-top: 1px solid var(--line); border-bottom: 1px solid var(--line); }
.facts dt { font-size: 0.72rem; color: var(--muted); text-transform: uppercase; letter-spacing: 0.06em; }
.facts dd { margin: 2px 0 0; font-weight: 600; }

.issues { background: color-mix(in srgb, var(--partial) 10%, var(--card)); border: 1px solid color-mix(in srgb, var(--partial) 40%, transparent);
  border-radius: 16px; padding: 20px 28px; margin-bottom: 20px; }
.issues h2 { color: var(--partial); font-size: 1rem; margin-bottom: 6px; }

.chips { list-style: none; padding: 0; display: flex; flex-wrap: wrap; gap: 6px; }
.chips li { background: var(--chip); border-radius: 8px; padding: 3px 10px; font-size: 0.88rem; font-weight: 500; }
.news { list-style: none; padding: 0; }
.news li { position: relative; padding-left: 18px; margin: 6px 0; }
.news li::before { content: ""; position: absolute; left: 2px; top: 0.6em; width: 7px; height: 7px; border-radius: 50%; background: var(--accent); }
a.subtle { font-size: 0.85rem; text-decoration: none; margin-left: 4px; }
.sources { font-size: 0.88rem; word-break: break-all; }

.columns { display: grid; grid-template-columns: repeat(auto-fit, minmax(240px, 1fr)); gap: 0 32px; }
.checklist { list-style: none; padding: 0; }
.checklist li { position: relative; padding-left: 28px; margin: 8px 0; }
.checklist li::before { position: absolute; left: 0; top: 0.15em; width: 20px; height: 20px; border-radius: 6px; display: grid;
  place-items: center; font-size: 0.75rem; font-weight: 700; }
.checklist-must li::before { content: "✓"; color: var(--ok); background: color-mix(in srgb, var(--ok) 14%, transparent); }
.checklist-nice li::before { content: "+"; color: var(--accent); background: color-mix(in srgb, var(--accent) 14%, transparent); }
.red-flags { margin-top: 20px; padding: 4px 18px 12px; border-radius: 12px; background: color-mix(in srgb, var(--failed) 9%, var(--card)); }
.red-flags h3 { color: var(--failed); }

.cards { display: grid; gap: 14px; }
.card { background: var(--raised); border: 1px solid var(--line); border-radius: 12px; padding: 18px 20px; }
.card-first { border-color: color-mix(in srgb, var(--accent) 55%, transparent); box-shadow: 0 0 0 3px color-mix(in srgb, var(--accent) 12%, transparent); }
.card-head { display: flex; align-items: center; gap: 14px; }
.card-head h3 { margin: 0; font-size: 1.08rem; text-transform: none; letter-spacing: 0; color: var(--text); }
.card-head p { margin: 0; font-size: 0.92rem; }
.avatar { flex: none; width: 44px; height: 44px; border-radius: 50%; display: grid; place-items: center; font-weight: 700;
  font-size: 0.95rem; color: hsl(var(--hue) 55% 32%); background: hsl(var(--hue) 70% 88%); }
@media (prefers-color-scheme: dark) { .avatar { color: hsl(var(--hue) 70% 85%); background: hsl(var(--hue) 35% 28%); } }
.badges { display: flex; flex-wrap: wrap; gap: 6px; margin: 14px 0 6px; }
.badge { font-size: 0.78rem; font-weight: 600; padding: 2px 10px; border-radius: 999px; background: var(--chip); color: var(--muted); }
.badge-verified { color: var(--ok); background: color-mix(in srgb, var(--ok) 14%, transparent); }
.badge-unverified { color: var(--partial); background: color-mix(in srgb, var(--partial) 14%, transparent); }
.badge-first { color: var(--card); background: var(--accent); }
.dots { letter-spacing: 1px; font-size: 0.7rem; }
.hook { background: color-mix(in srgb, var(--accent) 8%, var(--card)); border-left: 3px solid var(--accent); border-radius: 0 8px 8px 0;
  padding: 10px 14px; }
.hook strong { display: block; font-size: 0.72rem; text-transform: uppercase; letter-spacing: 0.06em; color: var(--accent); }
.profiles { display: flex; flex-wrap: wrap; gap: 8px; margin: 12px 0 4px; }
a.pill { font-size: 0.85rem; font-weight: 600; text-decoration: none; padding: 4px 12px; border: 1px solid var(--line);
  border-radius: 999px; background: var(--card); }
a.pill:hover { border-color: var(--accent); }
details { margin-top: 12px; }
details summary { cursor: pointer; color: var(--muted); font-size: 0.88rem; }
.evidence { list-style: none; padding: 0; }
.evidence li { margin: 10px 0; font-size: 0.9rem; }
blockquote { margin: 6px 0 0; padding: 4px 12px; border-left: 3px solid var(--line); color: var(--muted); font-style: italic; }

.recipient { display: flex; align-items: center; gap: 14px; padding-bottom: 16px; margin-bottom: 16px; border-bottom: 1px solid var(--line); }
.recipient p { margin: 0; }
.draft { margin-top: 18px; background: var(--raised); border: 1px solid var(--line); border-radius: 14px 14px 14px 4px; padding: 16px 20px; }
.draft-head { display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px; }
.draft p#draft-message { margin: 0; white-space: pre-wrap; font-size: 1.02rem; }
.draft button { font: inherit; font-size: 0.8rem; font-weight: 600; padding: 4px 12px; border-radius: 8px; border: 1px solid var(--line);
  background: var(--card); color: var(--text); cursor: pointer; }
.draft button:hover { border-color: var(--accent); color: var(--accent); }

.eyebrow { display: flex; align-items: center; gap: 8px; }
.run-info { position: relative; display: flex; margin: 0; }
.run-info svg { display: block; }
.run-info summary { list-style: none; display: flex; cursor: pointer; color: var(--muted); }
.run-info summary::-webkit-details-marker { display: none; }
.run-info summary:hover, .run-info[open] summary { color: var(--accent); }
.run-info .facts { position: absolute; top: 28px; left: -12px; z-index: 1; display: grid; gap: 6px; margin: 0; padding: 14px 16px;
  min-width: 280px; background: var(--card); border: 1px solid var(--line); border-radius: 12px; box-shadow: 0 8px 24px rgb(0 0 0 / 0.12);
  text-transform: none; letter-spacing: normal; font-size: 0.85rem; color: var(--text); }
.run-info .facts div { display: flex; justify-content: space-between; gap: 24px; }
.run-info .facts dd { margin: 0; font-weight: 500; text-align: right; overflow-wrap: anywhere; }

@media (max-width: 560px) {
  section, .hero { padding: 20px; }
  h1 { font-size: 1.7rem; }
}
`;
