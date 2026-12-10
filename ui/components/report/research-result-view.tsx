import type { ReactNode } from "react";
import type { Report, ResearchResult } from "../../../src/core/contract.js";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { mergeClassNames } from "@/lib/utils/merge-class-names";

type Contact = Report["people"][number];

/**
 * One Research Result for the Opportunity page: its Issues, a header with the role, then the Report (company, role,
 * Contacts and Outreach), or, for a Failed one, a note that no Report was produced.
 * Uses no client-only APIs, so it renders on the server or to a string.
 */
export function ResearchResultView({ result }: { result: ResearchResult }) {
  const { report } = result;
  return (
    <div className="flex flex-col gap-6">
      <Issues issues={result.issues} />
      <Header report={report} />
      {report && <ReportView report={report} />}
    </div>
  );
}

function Issues({ issues }: { issues: string[] }) {
  if (issues.length === 0) return null;
  return (
    <aside className="rounded-2xl border border-amber-300 bg-amber-50 px-8 py-5 text-amber-900">
      <h2 className="font-semibold">⚠ {issues.length === 1 ? "1 Issue" : `${issues.length} Issues`}</h2>
      <ul className="mt-2 list-disc pl-5 text-sm">
        {issues.map((issue, i) => (
          <li key={i}>{issue}</li>
        ))}
      </ul>
    </aside>
  );
}

function ReportView({ report }: { report: Report }) {
  return (
    <>
      <Company company={report.company} />
      <Role role={report.role} />
      <Contacts contacts={report.people} firstContact={report.outreach.firstContact} />
      <Outreach outreach={report.outreach} contacts={report.people} />
    </>
  );
}

const workModeLabel: Record<NonNullable<Report["role"]["workMode"]>, string> = {
  remote: "Remote",
  hybrid: "Hybrid",
  onsite: "On-site",
};

// The role the Report is about, with its links.
function Header({ report }: { report: ResearchResult["report"] }) {
  return (
    <header className="flex flex-col gap-2 rounded-2xl border border-t-4 border-t-primary bg-card px-8 py-7 shadow-sm">
      <h1 className="text-3xl font-semibold tracking-tight">{report ? report.role.title : "No Report was produced"}</h1>
      {report ? (
        <RoleHeader report={report} />
      ) : (
        <p className="text-muted-foreground">This Research Run Failed. Its Issues say why.</p>
      )}
    </header>
  );
}

function RoleHeader({ report: { role, company, links } }: { report: Report }) {
  const posting = links.find((l) => l.label === "Job Posting");
  return (
    <>
      <p className="text-lg">
        at{" "}
        {company.website ? (
          <ExternalLink href={company.website} className="font-semibold">
            {company.name}
          </ExternalLink>
        ) : (
          <span className="font-semibold">{company.name}</span>
        )}
        {role.team && <span className="text-muted-foreground"> · {role.team}</span>}
      </p>
      <Facts
        ruled
        facts={[
          ["Location", role.location],
          ["Work mode", role.workMode && workModeLabel[role.workMode]],
          ["Salary", role.salary],
        ]}
      />
      {links.length > 0 && (
        <div className="mt-2 flex flex-wrap items-center gap-2">
          {posting && (
            <Button asChild>
              <a href={posting.url} target="_blank" rel="noopener noreferrer">
                View the Job Posting ↗
              </a>
            </Button>
          )}
          {links
            .filter((l) => l !== posting)
            .map((l, i) => (
              <Pill key={i} href={l.url}>
                {l.label} ↗
              </Pill>
            ))}
        </div>
      )}
    </>
  );
}

function Company({ company }: { company: Report["company"] }) {
  return (
    <Section title="Company">
      <p className="text-[1.05rem]">
        <strong>{company.name}</strong>: {company.what}
      </p>
      <Facts
        ruled
        facts={[
          ["Stage", company.stage],
          ["Size", company.size === undefined ? undefined : `${company.size.toLocaleString("en")} people`],
        ]}
      />
      {company.stack.length > 0 && (
        <Subsection title="Stack">
          <div className="flex flex-wrap gap-2">
            {company.stack.map((s, i) => (
              <Badge key={i} variant="secondary">
                {s}
              </Badge>
            ))}
          </div>
        </Subsection>
      )}
      {company.news.length > 0 && (
        <Subsection title="News">
          <ul className="flex flex-col gap-1.5">
            {company.news.map((n, i) => (
              <li
                key={i}
                className="relative pl-5 before:absolute before:top-[0.6em] before:left-0.5 before:size-2 before:rounded-full before:bg-primary"
              >
                {n.text}{" "}
                <ExternalLink href={n.sourceUrl} className="text-sm text-muted-foreground">
                  Source ↗
                </ExternalLink>
              </li>
            ))}
          </ul>
        </Subsection>
      )}
      {company.sources.length > 0 && (
        <details className="mt-2 text-sm">
          <summary className="cursor-pointer text-muted-foreground">Sources ({company.sources.length})</summary>
          <ul className="mt-2 list-disc pl-5 break-all">
            {company.sources.map((s, i) => (
              <li key={i}>
                <ExternalLink href={s}>{s}</ExternalLink>
              </li>
            ))}
          </ul>
        </details>
      )}
    </Section>
  );
}

function Role({ role }: { role: Report["role"] }) {
  return (
    <Section title="Role">
      <p className="text-[1.05rem]">{role.summary}</p>
      <div className="grid gap-x-8 gap-y-4 sm:grid-cols-2">
        <Subsection title="Must-haves">
          <Checklist items={role.mustHaves} mark="✓" className="bg-green-100 text-green-800" />
        </Subsection>
        <Subsection title="Nice-to-haves">
          <Checklist items={role.niceToHaves} mark="+" className="bg-blue-100 text-blue-800" />
        </Subsection>
      </div>
      {role.redFlags.length > 0 && (
        <div className="rounded-xl bg-red-50 px-5 py-4">
          <h3 className="mb-1 text-xs font-medium tracking-wide text-red-800 uppercase">⚠ Red flags</h3>
          <ul className="list-disc pl-5 text-red-900">
            {role.redFlags.map((f, i) => (
              <li key={i}>{f}</li>
            ))}
          </ul>
        </div>
      )}
    </Section>
  );
}

const kindLabel: Record<Contact["kind"], string> = {
  hiring_manager: "Hiring manager",
  team_lead: "Team lead",
  team_member: "Team member",
  recruiter: "Recruiter",
  other: "Other",
};

function Contacts({ contacts, firstContact }: { contacts: Contact[]; firstContact: string | undefined }) {
  return (
    <Section title="Contacts" count={contacts.length}>
      {contacts.length === 0 ? (
        <p className="text-muted-foreground">No Contacts were found.</p>
      ) : (
        <div className="grid gap-4">
          {contacts.map((contact, i) => (
            <ContactCard key={i} contact={contact} writeFirst={contact.name === firstContact} />
          ))}
        </div>
      )}
    </Section>
  );
}

function ContactCard({ contact, writeFirst }: { contact: Contact; writeFirst: boolean }) {
  return (
    <article
      className={mergeClassNames(
        "flex flex-col gap-3 rounded-xl border bg-background/50 px-5 py-4",
        writeFirst && "border-primary/60 ring-3 ring-primary/10",
      )}
    >
      <div className="flex items-center gap-3.5">
        <Avatar name={contact.name} />
        <div>
          <h3 className="font-semibold">{contact.name}</h3>
          <p className="text-sm text-muted-foreground">{contact.role}</p>
        </div>
      </div>
      <div className="flex flex-wrap gap-2">
        {writeFirst && <Badge className="rounded-full px-2.5">Write first</Badge>}
        <Badge variant="secondary" className="rounded-full px-2.5">
          {kindLabel[contact.kind]}
        </Badge>
        {contact.verification && <Verification verification={contact.verification} />}
        <Badge variant="secondary" className="rounded-full px-2.5">
          <span className="text-[0.65rem] tracking-[1px]">{confidenceDots[contact.confidence]}</span>{" "}
          {contact.confidence} confidence
        </Badge>
      </div>
      <p className="text-sm">{contact.whyRelevant}</p>
      {contact.hook && (
        <p className="rounded-r-lg border-l-3 border-primary bg-muted px-4 py-2.5 text-sm">
          <strong className="block text-xs tracking-wide uppercase">Hook</strong>
          {contact.hook}
        </p>
      )}
      {contact.profiles.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {contact.profiles.map((p, i) => (
            <Pill key={i} href={p.url}>
              {p.network.charAt(0).toUpperCase() + p.network.slice(1)} ↗
            </Pill>
          ))}
        </div>
      )}
      {contact.evidence.length > 0 && (
        <details className="text-sm">
          <summary className="cursor-pointer text-muted-foreground">Evidence ({contact.evidence.length})</summary>
          <ul className="mt-2 flex flex-col gap-2">
            {contact.evidence.map((e, i) => (
              <li key={i}>
                <ExternalLink href={e.url}>{e.source}</ExternalLink>{" "}
                <span className="text-muted-foreground">· {e.fetched ? "page read" : "search snippet only"}</span>
                {e.snippet && (
                  <blockquote className="mt-1 border-l-2 pl-3 text-muted-foreground">{e.snippet}</blockquote>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
    </article>
  );
}

function Verification({ verification }: { verification: NonNullable<Contact["verification"]> }) {
  return verification === "verified" ? (
    <Badge className="rounded-full border-transparent bg-green-100 px-2.5 text-green-800">✓ Verified</Badge>
  ) : (
    <Badge className="rounded-full border-transparent bg-amber-100 px-2.5 text-amber-800">Unverified</Badge>
  );
}

function Outreach({ outreach, contacts }: { outreach: Report["outreach"]; contacts: Contact[] }) {
  const first = contacts.find((c) => c.name === outreach.firstContact);
  return (
    <Section title="Outreach">
      {outreach.firstContact && (
        <div className="flex items-center gap-3.5 border-b pb-4">
          <Avatar name={outreach.firstContact} />
          <div>
            <h3 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">Write first to</h3>
            <p>
              <strong>{outreach.firstContact}</strong>
              {first && <span className="text-muted-foreground"> · {first.role}</span>}
            </p>
          </div>
        </div>
      )}
      <Subsection title="Angle">
        <p className="text-[1.05rem]">{outreach.angle}</p>
      </Subsection>
      <Subsection title="Draft message">
        <p className="rounded-xl rounded-bl-sm border bg-background/50 px-5 py-4 whitespace-pre-wrap">
          {outreach.draftMessage}
        </p>
      </Subsection>
    </Section>
  );
}

function Section({ title, count, children }: { title: string; count?: number; children: ReactNode }) {
  return (
    <Card className="rounded-2xl">
      <CardHeader className="px-8">
        <CardTitle className="flex items-center gap-2 text-xl">
          <h2>{title}</h2>
          {count !== undefined && count > 0 && (
            <Badge variant="secondary" className="rounded-full">
              {count}
            </Badge>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 px-8">{children}</CardContent>
    </Card>
  );
}

function Subsection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div>
      <h3 className="mb-1 text-xs font-medium tracking-wide text-muted-foreground uppercase">{title}</h3>
      {children}
    </div>
  );
}

// Labelled values in a row, leaving out the ones that are missing.
function Facts({ facts, ruled = false }: { facts: [string, string | undefined][]; ruled?: boolean }) {
  const shown = facts.filter((f): f is [string, string] => Boolean(f[1]));
  if (shown.length === 0) return null;
  return (
    <dl className={mergeClassNames("flex flex-wrap gap-x-9 gap-y-3", ruled && "my-2 border-y py-4")}>
      {shown.map(([label, value]) => (
        <div key={label}>
          <dt className="text-xs tracking-wide text-muted-foreground uppercase">{label}</dt>
          <dd className="font-medium">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function Checklist({ items, mark, className }: { items: string[]; mark: string; className: string }) {
  if (items.length === 0) return <p className="text-muted-foreground">None.</p>;
  return (
    <ul className="flex flex-col gap-2">
      {items.map((item, i) => (
        <li key={i} className="flex gap-2.5">
          <span
            aria-hidden
            className={mergeClassNames(
              "mt-0.5 grid size-5 shrink-0 place-items-center rounded-md text-xs font-bold",
              className,
            )}
          >
            {mark}
          </span>
          {item}
        </li>
      ))}
    </ul>
  );
}

const confidenceDots: Record<Contact["confidence"], string> = {
  high: "●●●",
  medium: "●●○",
  low: "●○○",
};

// A Contact's initials on a colour that stays the same for their name.
function Avatar({ name }: { name: string }) {
  const initials = name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0] ?? "")
    .join("")
    .toUpperCase();
  const hue = [...name].reduce((sum, c) => sum + c.charCodeAt(0), 0) % 360;
  return (
    <span
      aria-hidden
      className="grid size-11 shrink-0 place-items-center rounded-full text-[0.95rem] font-bold"
      style={{
        color: `hsl(${hue} 55% 32%)`,
        background: `hsl(${hue} 70% 88%)`,
      }}
    >
      {initials}
    </span>
  );
}

function Pill({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="rounded-full border bg-card px-3 py-1 text-sm font-medium hover:border-primary"
    >
      {children}
    </a>
  );
}

function ExternalLink({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className={mergeClassNames("text-primary underline-offset-4 hover:underline", className)}
    >
      {children}
    </a>
  );
}
