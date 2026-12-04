import type { ReactNode } from "react";
import type { Report, ResearchResult } from "../../../src/core/contract.js";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { cn } from "@/lib/utils";
import { StateBadge } from "./state-badge";

type Contact = Report["people"][number];

/**
 * One Research Result for the Opportunity page: its Issues, then the Report (role, company, Contacts and
 * Outreach), or, for a Failed one, a note that no Report was produced. The run's details close it.
 * Uses no client-only APIs, so it renders on the server or to a string.
 */
export function ResearchResultView({ result }: { result: ResearchResult }) {
  const { report } = result;
  return (
    <div className="flex flex-col gap-6">
      <Issues issues={result.issues} />
      {report ? <ReportView report={report} /> : <NoReport />}
      <RunDetails result={result} />
    </div>
  );
}

function Issues({ issues }: { issues: string[] }) {
  if (issues.length === 0) return null;
  return (
    <aside className="rounded-xl border border-amber-300 bg-amber-50 px-6 py-4 text-amber-900">
      <h2 className="font-semibold">{issues.length === 1 ? "1 Issue" : `${issues.length} Issues`}</h2>
      <ul className="mt-2 list-disc pl-5 text-sm">
        {issues.map((issue, i) => (
          <li key={i}>{issue}</li>
        ))}
      </ul>
    </aside>
  );
}

function NoReport() {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-xl">No Report was produced</CardTitle>
        <CardDescription>This Research Run Failed. Its Issues say why.</CardDescription>
      </CardHeader>
    </Card>
  );
}

function ReportView({ report }: { report: Report }) {
  return (
    <>
      <Header report={report} />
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

function Header({ report: { role, company, links } }: { report: Report }) {
  return (
    <header className="flex flex-col gap-2">
      <h1 className="text-3xl font-semibold tracking-tight">{role.title}</h1>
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
        facts={[
          ["Location", role.location],
          ["Work mode", role.workMode && workModeLabel[role.workMode]],
          ["Salary", role.salary],
        ]}
      />
      {links.length > 0 && (
        <div className="flex flex-wrap gap-3 text-sm">
          {links.map((l, i) => (
            <ExternalLink key={i} href={l.url}>
              {l.label} ↗
            </ExternalLink>
          ))}
        </div>
      )}
    </header>
  );
}

function Company({ company }: { company: Report["company"] }) {
  return (
    <Section title="Company">
      <p>
        <strong>{company.name}</strong>: {company.what}
      </p>
      <Facts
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
          <ul className="list-disc pl-5">
            {company.news.map((n, i) => (
              <li key={i}>
                {n.text} <ExternalLink href={n.sourceUrl}>Source ↗</ExternalLink>
              </li>
            ))}
          </ul>
        </Subsection>
      )}
      {company.sources.length > 0 && (
        <details className="mt-4 text-sm">
          <summary className="cursor-pointer text-muted-foreground">Sources ({company.sources.length})</summary>
          <ul className="mt-2 list-disc pl-5">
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
      <p>{role.summary}</p>
      <div className="grid gap-4 sm:grid-cols-2">
        <Subsection title="Must-haves">
          <List items={role.mustHaves} />
        </Subsection>
        <Subsection title="Nice-to-haves">
          <List items={role.niceToHaves} />
        </Subsection>
      </div>
      {role.redFlags.length > 0 && (
        <Subsection title="Red flags">
          <ul className="list-disc pl-5 text-red-800">
            {role.redFlags.map((f, i) => (
              <li key={i}>{f}</li>
            ))}
          </ul>
        </Subsection>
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
        <div className="grid gap-4 sm:grid-cols-2">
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
    <article className={cn("flex flex-col gap-3 rounded-lg border p-4", writeFirst && "border-primary")}>
      <div>
        <h3 className="font-semibold">{contact.name}</h3>
        <p className="text-sm text-muted-foreground">{contact.role}</p>
      </div>
      <div className="flex flex-wrap gap-2">
        {writeFirst && <Badge>Write first</Badge>}
        <Badge variant="outline">{kindLabel[contact.kind]}</Badge>
        {contact.verification && <Verification verification={contact.verification} />}
        <Badge variant="outline">{contact.confidence} confidence</Badge>
      </div>
      <p className="text-sm">{contact.whyRelevant}</p>
      {contact.hook && (
        <p className="text-sm">
          <strong>Hook: </strong>
          {contact.hook}
        </p>
      )}
      {contact.profiles.length > 0 && (
        <div className="flex flex-wrap gap-3 text-sm">
          {contact.profiles.map((p, i) => (
            <ExternalLink key={i} href={p.url}>
              {p.network.charAt(0).toUpperCase() + p.network.slice(1)} ↗
            </ExternalLink>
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
                {e.snippet && <blockquote className="mt-1 border-l-2 pl-3 text-muted-foreground">{e.snippet}</blockquote>}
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
    <Badge className="border-transparent bg-green-100 text-green-800">✓ Verified</Badge>
  ) : (
    <Badge className="border-transparent bg-neutral-200 text-neutral-700">Unverified</Badge>
  );
}

function Outreach({ outreach, contacts }: { outreach: Report["outreach"]; contacts: Contact[] }) {
  const first = contacts.find((c) => c.name === outreach.firstContact);
  return (
    <Section title="Outreach">
      {outreach.firstContact && (
        <Subsection title="Write first to">
          <p>
            <strong>{outreach.firstContact}</strong>
            {first && <span className="text-muted-foreground"> · {first.role}</span>}
          </p>
        </Subsection>
      )}
      <Subsection title="Angle">
        <p>{outreach.angle}</p>
      </Subsection>
      <Subsection title="Draft message">
        <p className="rounded-lg bg-muted p-4 whitespace-pre-wrap">{outreach.draftMessage}</p>
      </Subsection>
    </Section>
  );
}

function RunDetails({ result: { status, meta } }: { result: ResearchResult }) {
  return (
    <Section title="Research Run">
      <div className="flex items-center gap-2">
        <span className="text-sm text-muted-foreground">Status</span>
        <StateBadge state={status} />
      </div>
      <Facts
        facts={[
          ["Model", meta.model],
          ["Input tokens", meta.inputTokens.toLocaleString("en")],
          ["Output tokens", meta.outputTokens.toLocaleString("en")],
          ["Cost", meta.costUsd === null ? "unknown cost" : `$${meta.costUsd.toFixed(4)}`],
          ["Duration", `${(meta.durationMs / 1000).toFixed(1)}s`],
        ]}
      />
    </Section>
  );
}

function Section({ title, count, children }: { title: string; count?: number; children: ReactNode }) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-xl">
          <h2>{title}</h2>
          {count !== undefined && count > 0 && (
            <Badge variant="secondary" className="rounded-full">
              {count}
            </Badge>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">{children}</CardContent>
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
function Facts({ facts }: { facts: [string, string | undefined][] }) {
  const shown = facts.filter((f): f is [string, string] => Boolean(f[1]));
  if (shown.length === 0) return null;
  return (
    <dl className="flex flex-wrap gap-x-8 gap-y-2">
      {shown.map(([label, value]) => (
        <div key={label}>
          <dt className="text-xs tracking-wide text-muted-foreground uppercase">{label}</dt>
          <dd className="font-medium">{value}</dd>
        </div>
      ))}
    </dl>
  );
}

function List({ items }: { items: string[] }) {
  if (items.length === 0) return <p className="text-muted-foreground">None.</p>;
  return (
    <ul className="list-disc pl-5">
      {items.map((item, i) => (
        <li key={i}>{item}</li>
      ))}
    </ul>
  );
}

function ExternalLink({ href, className, children }: { href: string; className?: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className={cn("text-primary underline-offset-4 hover:underline", className)}>
      {children}
    </a>
  );
}
