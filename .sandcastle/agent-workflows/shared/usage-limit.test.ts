import { describe, expect, it } from "vitest";
import { usageLimitIn } from "./usage-limit";

describe("usageLimitIn", () => {
  it("reads the reset time from Claude Code's limit message", () => {
    const error = new Error(
      "claude-code exited with code 1:\nYou've hit your 5-hour limit · resets 1:30pm (UTC)"
    );
    expect(usageLimitIn(error)).toEqual({ resets: "1:30pm (UTC)" });
  });

  it("knows the weekly limit too", () => {
    expect(usageLimitIn(new Error("You've hit your weekly limit"))).toEqual({
      resets: undefined,
    });
  });

  it("leaves any other failure alone", () => {
    expect(
      usageLimitIn(new Error("claude-code exited with code 1:\nTypeError"))
    ).toBeUndefined();
  });
});
