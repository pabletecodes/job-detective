import * as fs from "node:fs";
import * as path from "node:path";
import * as sandcastle from "@ai-hero/sandcastle";
import { noSandbox } from "@ai-hero/sandcastle/sandboxes/no-sandbox";
import { claudeAgent } from "../shared/common";
import { usageLimitIn } from "../shared/usage-limit";

// Like the one-off implementer: the agent edits and commits, through the
// pre-commit hook; the workflow pushes and opens the PR.
try {
  await sandcastle.run({
    name: "build-ticket",
    agent: claudeAgent(),
    sandbox: noSandbox(),
    logging: { type: "stdout" },
    promptFile: path.join(import.meta.dirname, "build-prompt.md"),
  });
} catch (error) {
  // Still a failure, so nothing is merged. The step outputs tell the
  // workflow it was the account, not the ticket, that stopped.
  const limit = usageLimitIn(error);
  if (limit && process.env.GITHUB_OUTPUT) {
    fs.appendFileSync(
      process.env.GITHUB_OUTPUT,
      `usage-limited=true\nresets=${limit.resets ?? ""}\n`
    );
  }
  throw error;
}
