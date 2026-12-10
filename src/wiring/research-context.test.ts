import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { defaultBudget, defaultSourceTimeoutMs } from "../core/context.js";
import { Profile } from "../core/contract.js";
import { supportedAts } from "./ats.js";
import { buildResearchContext } from "./research-context.js";

const repoRoot = fileURLToPath(new URL("../..", import.meta.url));

describe("buildResearchContext", () => {
  it("builds the context from the settings", async () => {
    const model = "fake:test/fixtures/llm-replies.submit-report.json";
    const profile = Profile.parse("Backend engineer looking for payments roles.");
    const onEvent = () => {};

    const ctx = await buildResearchContext({ LLM_MODEL: model }, repoRoot, { profile, onEvent });

    expect(ctx.llm.model).toBe("fake");
    expect(ctx.budget).toEqual(defaultBudget);
    expect(ctx.sources.map((source) => source.id)).toEqual(["ats"]);
    expect(ctx.sourceTimeoutMs).toBe(defaultSourceTimeoutMs);
    expect(ctx.ats).toBe(supportedAts);
    expect(ctx.profile).toBe(profile);
    expect(ctx.onEvent).toBe(onEvent);
  });

  it("refuses an unknown Source", async () => {
    const profile = Profile.parse("Anything.");
    await expect(
      buildResearchContext({ LLM_MODEL: "fake:test/fixtures/llm-replies.submit-report.json", SOURCES: "nope" }, repoRoot, {
        profile,
        onEvent: () => {},
      }),
    ).rejects.toThrow(/Unknown Source "nope"/);
  });
});
