import { describe, expect, it } from "vitest";
import { fakeAts } from "../../../test/fakes/fake-ats.js";
import type { Ats, AtsCompany, AtsRole } from "../ats.js";
import { Finding } from "../contract.js";
import type { SourceDeps } from "../source.js";
import { atsSource } from "./ats.js";

const posting = "https://jobs.acme-ats.example/acme-payments/1234";
const acme = { company: "Acme Payments", domain: "acmepayments.example", role: "Senior Backend Engineer" };

const role: AtsRole = {
  title: "Senior Backend Engineer",
  team: "Payments Platform",
  locations: ["Madrid, Spain", "Barcelona, Spain"],
  workMode: "hybrid",
  salary: "€65K – €85K",
  description: "Acme Payments moves money for small shops.",
};
const company: AtsCompany = { name: "Acme Payments", website: "https://acmepayments.example/" };

const noUse = async () => {
  throw new Error("The ats Source doesn't search, fetch pages or call HTTP itself");
};

function deps(ats: Ats, signal = new AbortController().signal): SourceDeps {
  return {
    search: { search: noUse },
    fetcher: { fetchPage: noUse },
    http: { getJson: noUse, postJson: noUse },
    ats: [ats],
    signal,
  };
}

const facts = (findings: Finding[]) =>
  Object.fromEntries(findings.flatMap((f) => (f.kind === "fact" ? [[`${f.about}.${f.field}`, f.value]] : [])));

describe("the ats Source", () => {
  it("returns the role and company facts and the description the ATS gives, with Evidence pointing at the posting", async () => {
    const { findings, issues } = await atsSource.run(acme, posting, deps(fakeAts({ role, company })));

    expect(issues).toEqual([]);
    expect(findings.map((f) => Finding.parse(f))).toEqual(findings);
    expect(facts(findings)).toEqual({
      "role.title": "Senior Backend Engineer",
      "role.team": "Payments Platform",
      "role.location": "Madrid, Spain, Barcelona, Spain",
      "role.workMode": "hybrid",
      "role.salary": "€65K – €85K",
      "company.name": "Acme Payments",
      "company.website": "https://acmepayments.example/",
    });
    expect(findings).toContainEqual({
      kind: "page",
      need: "role",
      title: "Senior Backend Engineer",
      text: "Acme Payments moves money for small shops.",
      evidence: { source: "ats", url: posting, fetched: true },
    });
    expect(findings.every((f) => f.evidence.source === "ats" && f.evidence.url === posting && f.evidence.fetched)).toBe(true);
  });

  it("leaves out the facts the ATS doesn't give", async () => {
    const bare = fakeAts({ role: { title: "Senior Backend Engineer", locations: [] }, company: { name: "Acme Payments" } });

    const { findings } = await atsSource.run(acme, posting, deps(bare));

    expect(facts(findings)).toEqual({ "role.title": "Senior Backend Engineer", "company.name": "Acme Payments" });
    expect(findings.some((f) => f.kind === "page")).toBe(false);
  });

  it("asks the ATS with the abort signal it is given", async () => {
    const ats = fakeAts({ role, company });
    const { signal } = new AbortController();

    await atsSource.run(acme, posting, deps(ats, signal));

    expect(ats.signals).toEqual([signal, signal]);
  });

  it("keeps the company facts and returns an Issue, without throwing, when the role can't be read", async () => {
    const ats = fakeAts({ role: new Error("Couldn't read the Job Posting from Acme ATS: it answered 404 Not Found"), company });

    const { findings, issues } = await atsSource.run(acme, posting, deps(ats));

    expect(facts(findings)).toEqual({ "company.name": "Acme Payments", "company.website": "https://acmepayments.example/" });
    expect(issues).toEqual([expect.stringMatching(/role.*404 Not Found/)]);
  });

  it("keeps the role facts and returns an Issue when the company can't be read", async () => {
    const ats = fakeAts({ role, company: new Error("Couldn't read the Job Posting from Acme ATS: it answered 403 Forbidden") });

    const { findings, issues } = await atsSource.run(acme, posting, deps(ats));

    expect(facts(findings)).toHaveProperty("role.title", "Senior Backend Engineer");
    expect(facts(findings)).not.toHaveProperty("company.name");
    expect(issues).toEqual([expect.stringMatching(/company.*403 Forbidden/)]);
  });

  it("returns nothing, and asks nothing, for a Job Posting on no supported ATS", async () => {
    const ats = fakeAts({ role, company });

    const result = await atsSource.run(acme, "https://acmepayments.example/careers/senior-backend-engineer", deps(ats));

    expect(result).toEqual({ findings: [], issues: [] });
    expect(ats.signals).toEqual([]);
  });
});
