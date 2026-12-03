import { z } from "zod";

// The job seeker's own words: what they want, their experience and their red lines.
export const Profile = z.string().trim().min(1);
export type Profile = z.infer<typeof Profile>;

export const JobInput = z.object({
  jobId: z.string().min(1),
  url: z.url(),
  pageText: z.string().optional(),
  extraContext: z.array(z.object({ source: z.string(), text: z.string() })).optional(),
});
export type JobInput = z.infer<typeof JobInput>;

export const Employer = z.object({
  company: z.string().min(1),
  domain: z.string().optional(),
  role: z.string().optional(),
  team: z.string().optional(),
});
export type Employer = z.infer<typeof Employer>;

export const Need = z.enum(["role", "company", "people", "activity"]);
export type Need = z.infer<typeof Need>;

export const Evidence = z.object({
  source: z.string(),
  url: z.url(),
  snippet: z.string().optional(),
  // true when the page itself was read; false when only a search snippet mentions it.
  fetched: z.boolean(),
});
export type Evidence = z.infer<typeof Evidence>;

export const Finding = z.discriminatedUnion("kind", [
  z.object({
    kind: z.literal("person"),
    name: z.string(),
    title: z.string().optional(),
    profileUrl: z.url().optional(),
    evidence: Evidence,
  }),
  z.object({
    kind: z.literal("fact"),
    about: z.enum(["role", "company"]),
    field: z.string(),
    value: z.string(),
    evidence: Evidence,
  }),
  z.object({
    kind: z.literal("activity"),
    person: z.string().optional(),
    text: z.string(),
    evidence: Evidence,
  }),
  // The cleaned text of a page a Source read, for what code can't extract reliably.
  z.object({
    kind: z.literal("page"),
    need: Need,
    title: z.string().optional(),
    text: z.string(),
    evidence: Evidence.extend({ fetched: z.literal(true) }),
  }),
]);
export type Finding = z.infer<typeof Finding>;

export const Status = z.enum(["ok", "partial", "failed"]);
export type Status = z.infer<typeof Status>;

// null when the model's price is unknown; 0 for local models.
export const CostUsd = z.number().nonnegative().nullable();

export const Report = z.object({
  role: z.object({
    title: z.string(),
    team: z.string().optional(),
    location: z.string().optional(),
    workMode: z.enum(["remote", "hybrid", "onsite"]).optional(),
    salary: z.string().optional(),
    summary: z.string(),
    mustHaves: z.array(z.string()),
    niceToHaves: z.array(z.string()),
    redFlags: z.array(z.string()),
  }),
  company: z.object({
    name: z.string(),
    website: z.url().optional(),
    what: z.string(),
    stage: z.string().optional(),
    size: z.number().int().positive().optional(),
    stack: z.array(z.string()),
    news: z.array(z.object({ text: z.string(), sourceUrl: z.url() })),
    sources: z.array(z.url()),
  }),
  // The Contacts, ordered with the Profile in mind.
  people: z.array(
    z.object({
      name: z.string(),
      role: z.string(),
      kind: z.enum(["hiring_manager", "team_lead", "team_member", "recruiter", "other"]),
      whyRelevant: z.string(),
      profiles: z.array(z.object({ network: z.string(), url: z.url() })),
      evidence: z.array(Evidence),
      confidence: z.enum(["high", "medium", "low"]),
      hook: z.string().optional(),
      verification: z.enum(["verified", "unverified"]).optional(),
    }),
  ),
  outreach: z.object({
    firstContact: z.string().optional(),
    angle: z.string(),
    draftMessage: z.string(),
  }),
  links: z.array(z.object({ label: z.string(), url: z.url() })),
});
export type Report = z.infer<typeof Report>;

export const ResearchResult = z
  .object({
    status: Status,
    report: Report.nullable(),
    issues: z.array(z.string()),
    meta: z.object({
      jobId: z.string(),
      model: z.string(),
      promptVersion: z.string(),
      sources: z.array(z.string()),
      steps: z.number().int().nonnegative(),
      inputTokens: z.number().int().nonnegative(),
      outputTokens: z.number().int().nonnegative(),
      costUsd: CostUsd,
      durationMs: z.number().int().nonnegative(),
    }),
  })
  // Failed means no usable Report was produced; Ok and Partial always carry one.
  .refine((r) => (r.status === "failed") === (r.report === null), {
    message: "A Failed Research Result has no Report; an Ok or Partial one must have one",
    path: ["report"],
  });
export type ResearchResult = z.infer<typeof ResearchResult>;

// Which of the Budget's two limits a Research Run reached.
export const BudgetLimit = z.enum(["steps", "cost"]);
export type BudgetLimit = z.infer<typeof BudgetLimit>;

const event = <T extends string, S extends z.ZodRawShape>(type: T, shape: S) =>
  z.object({ type: z.literal(type), ts: z.iso.datetime(), jobId: z.string().min(1), ...shape });

// A Trace event. The core only emits them; entry points choose where they go.
export const AgentEvent = z.discriminatedUnion("type", [
  event("started", { url: z.url(), model: z.string(), sources: z.array(z.string()) }),
  event("source_run", {
    source: z.string(),
    findings: z.number().int().nonnegative(),
    durationMs: z.number().int().nonnegative(),
    // Why the Source produced no Findings, recorded as an Issue.
    issue: z.string().optional(),
  }),
  event("llm_call", {
    step: z.number().int().positive(),
    inputTokens: z.number().int().nonnegative(),
    outputTokens: z.number().int().nonnegative(),
    costUsd: CostUsd,
    durationMs: z.number().int().nonnegative(),
  }),
  event("tool_call", {
    step: z.number().int().positive(),
    tool: z.string(),
    input: z.unknown(),
    ok: z.boolean(),
    // Why the call failed, as sent back to the agent.
    error: z.string().optional(),
    // What a successful web tool returned, in a few words, such as "5 hits".
    summary: z.string().optional(),
    durationMs: z.number().int().nonnegative(),
  }),
  event("verification", {
    contact: z.string(),
    outcome: z.enum(["verified", "unverified", "dropped"]),
    reason: z.string().optional(),
  }),
  event("budget_hit", {
    exceeded: BudgetLimit,
    steps: z.number().int().nonnegative(),
    costUsd: CostUsd,
  }),
  event("finished", {
    status: Status,
    durationMs: z.number().int().nonnegative(),
  }),
]);
export type AgentEvent = z.infer<typeof AgentEvent>;
