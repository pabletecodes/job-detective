import { describe, expect, it } from "vitest";
import { selectSources } from "./sources.js";

const ids = (setting: string | undefined) => selectSources(setting).map((source) => source.id);

describe("selectSources", () => {
  it.each([
    ["unset", undefined],
    ["blank", " "],
  ])("uses every registered Source when SOURCES is %s", (_case, setting) => {
    expect(ids(setting)).toEqual(["ats"]);
  });

  it("uses the Sources SOURCES names", () => {
    expect(ids(" ats ")).toEqual(["ats"]);
  });

  it("fails clearly on an unknown Source id, listing the known ones", () => {
    expect(() => selectSources("ats,linkedin")).toThrow('Unknown Source "linkedin". Known Sources: ats.');
  });
});
