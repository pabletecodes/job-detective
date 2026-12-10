# Job Detective

An agent that takes a **Job Posting** and researches the role, the company and the people worth contacting, producing a **Report** the job seeker uses to decide how to approach it.

## Language

### Input

**Job Posting**:
A single open position published by a company, identified by its URL. _Job_ is short for it, as in `jobId`: the id worked out from its URL, which its **Research Runs** and its **Opportunity** share.
_Avoid_: Offer, opening, listing

**Profile**:
The job seeker's own description of what they are looking for, their experience and their red lines.
_Avoid_: CV, user settings

**Extra Context**:
Information about a **Job Posting** that the job seeker supplies by hand because it is only visible when logged in, such as LinkedIn's "Meet the hiring team".
_Avoid_: Notes, hints

### Research

**Research Run**:
One attempt to research one **Job Posting**.
_Avoid_: Job, execution

**Task**:
One of the fixed parts a **Research Run** goes through in order: identifying the **Employer**, collecting **Findings**, drafting the **Report**, verifying its **Contacts** and deciding the **Status**.
_Avoid_: Step, stage, phase

**Step**:
One call to the agent while it drafts the **Report**, together with the tools it asks to use.
_Avoid_: Turn, iteration

**Employer**:
The company a **Job Posting** is for, together with the role and team it points at.
_Avoid_: Target, subject, entity

**Need**:
A kind of information a **Report** requires: role, company, people or activity.
_Avoid_: Section, category

**Source**:
A place information about an **Employer** can come from, such as the company's website, its GitHub organisation or LinkedIn.
_Avoid_: Provider, scraper, integration

**Finding**:
A single piece of information about an **Employer** obtained from a **Source**: a fact, a person, an **Activity** or the text of a page.
_Avoid_: Result, hit, datum

**Evidence**:
The page that backs a **Finding** or a claim in a **Report**.
_Avoid_: Citation, reference, proof

**Activity**:
Something a person or company published, such as a talk, post or project.
_Avoid_: Content, posts

**Budget**:
The most **Steps** and money a single **Research Run** may spend.
_Avoid_: Limit, quota

### Output

**Report**:
What a **Research Run** learned about a **Job Posting**: the role, the company, the **Contacts** and the **Outreach**.
_Avoid_: Summary, dossier, brief

**Research Result**:
The outcome of a **Research Run**: its **Status**, its **Report** if one was produced, and its **Issues**.
_Avoid_: Response, output

**Issue**:
Something that went wrong during a **Research Run** without stopping it, such as a blocked **Source**. Not a GitHub issue in this repo's tracker.
_Avoid_: Error, warning

**Status**:
How complete a **Research Result** is: **Ok**, **Partial** or **Failed**.

**Ok**:
A **Status** meaning the **Report** is complete.

**Partial**:
A **Status** meaning there is a usable **Report**, but something is missing from it.
_Avoid_: Incomplete, degraded

**Failed**:
A **Status** meaning no usable **Report** was produced.
_Avoid_: Error

**Running**:
Said of a **Research Run** the server is still running, before it has a **Research Result**.
_Avoid_: Pending, in progress

**Interrupted**:
Said of a **Research Run** that has no **Research Result** and that the server is no longer running, because the server stopped.
_Avoid_: Crashed, aborted, stale

**Contact**:
A real person at the **Employer** worth reaching out to, such as the hiring manager, a team lead, a team member or the recruiter.
_Avoid_: Lead, candidate, people, person

**Verified**:
Said of a **Contact** whose link to the company is confirmed by a trusted source. The opposite is **Unverified**.
_Avoid_: Confirmed, validated

**Hook**:
A piece of a **Contact**'s **Activity** that can be used to open a conversation.
_Avoid_: Icebreaker, angle

**Outreach**:
The proposed way in: which **Contact** to write to first, from what angle, and a draft message.
_Avoid_: Pitch, approach, cold message

### Observability

**Trace**:
The step-by-step record of what a **Research Run** did.
_Avoid_: Log, history

### Tracking

**Opportunity**:
A **Job Posting** the job seeker is considering, together with its **Research Runs**. Later, also how far they've got with it.
_Avoid_: Application, lead, job
