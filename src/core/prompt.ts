import type { Employer, Finding, JobInput, Profile } from "./contract.js";

// Bump whenever the prompt changes, so Research Results can be compared across versions.
export const PROMPT_VERSION = "1";

export function systemPrompt(profile: Profile): string {
  return `You research a Job Posting for a job seeker and write a Report: the role, the company, the Contacts worth reaching out to, and the Outreach.

Rules:
- Every claim needs Evidence: a URL you were given or found. Anything you can't back up stays empty.
- Only public professional information. Never contact anyone, apply or save anything.
- Weigh the role's red flags against the job seeker's Profile, order the Contacts so the most relevant to the Profile come first, and write the Outreach with the Profile in mind.
- Write the Report in English. Write the draft message in the Job Posting's language, in under 5 sentences.
- When you are done, call submit_report exactly once with the whole Report.

The job seeker's Profile:
${profile}`;
}

export function researchRequest(input: JobInput, employer: Employer, findings: Finding[]): string {
  const sections = [
    `Job Posting URL: ${input.url}`,
    `Employer:\n${JSON.stringify(employer, null, 2)}`,
    `Findings:\n${JSON.stringify(findings, null, 2)}`,
  ];
  if (input.pageText) sections.push(`Job Posting page text:\n${input.pageText}`);
  return sections.join("\n\n");
}
