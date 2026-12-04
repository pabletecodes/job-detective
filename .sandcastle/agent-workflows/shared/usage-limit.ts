// What Claude Code prints when the subscription runs out mid-run, as the
// agent's error carries it:
//   "claude-code exited with code 1:\nYou've hit your 5-hour limit · resets 1:30pm (UTC)"
// The workflow pauses the queue on it instead of parking the ticket: the
// ticket is fine, the account is just out until the reset.
export type UsageLimit = { readonly resets: string | undefined };

const limitHit = /You've hit your [^\n]*limit|usage limit reached/i;
const resetsAt = /resets ([^\n]+)/i;

export const usageLimitIn = (error: unknown): UsageLimit | undefined => {
  const text = error instanceof Error ? error.message : String(error);
  if (!limitHit.test(text)) return undefined;
  return { resets: resetsAt.exec(text)?.[1]?.trim() };
};
