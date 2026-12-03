# job-detective

## Agent skills

### Issue tracker

Issues live in GitHub Issues for `pabletecodes/job-detective`, managed through the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Uses the five default triage labels (`needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`). See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.

### Coding standards

Follow `CODING_STANDARDS.md` when writing code, and review against it.

## Verification checks

Run `npm run check` (`typecheck`, `test`) before you report a change as complete.

The pre-commit hook refuses any file over 5000 tokens, including one you only touched, so editing a large file means splitting it in the same change. Never commit with `--no-verify`.

## Software factory

Four GitHub Actions workflows run Claude on this repo's issues and pull requests, each through a Sandcastle script in `.sandcastle/agent-workflows/`. A label starts each one:

| Label                  | On    | Workflow                   | What it does                                                                                                    |
| ---------------------- | ----- | -------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `agent:explore`        | issue | `agent-explore.yml`        | Explores every labelled issue as one batch, comments, closes duplicates; easy calls go on to `agent:implement`. |
| `agent:implement`      | issue | `agent-implement.yml`      | Builds the ticket, opens a draft PR, labels it `agent:review`.                                                  |
| `agent:review`         | PR    | `agent-review.yml`         | Reviews cold against `CODING_STANDARDS.md` and the ticket, fixes what it can, marks the PR ready.               |
| `agent:implement-spec` | spec  | `agent-implement-spec.yml` | Decomposes the spec into a queue of tickets and builds them one at a time (a 15-minute cron is commented out).  |

The merge is always a human's. Status labels: `agent:in-progress`, `agent:blocked` (re-add the trigger label to retry) and `needs-a-human`. The workflow files' header comments explain each design choice.

The workflows need two repository secrets: `CLAUDE_CODE_OAUTH_TOKEN` (from `claude setup-token`) and `FACTORY_GH_TOKEN`, a fine-grained PAT on this repo with Issues, Pull requests, Contents, Workflows and Actions set to read/write.
