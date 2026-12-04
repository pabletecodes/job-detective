import { describe, expect, it } from "vitest";
import { jobIdFor } from "./job-id.js";

describe("jobIdFor", () => {
  it("makes a readable id from an Ashby URL", () => {
    expect(jobIdFor("https://jobs.ashbyhq.com/acme/payments-1234")).toBe("jobs-ashbyhq-com-acme-payments-1234");
  });

  it("drops a trailing slash", () => {
    expect(jobIdFor("https://jobs.ashbyhq.com/acme/payments-1234/")).toBe("jobs-ashbyhq-com-acme-payments-1234");
  });

  it("lowercases a mixed-case URL", () => {
    expect(jobIdFor("https://Jobs.AshbyHQ.com/Acme/Payments-1234")).toBe("jobs-ashbyhq-com-acme-payments-1234");
  });
});
