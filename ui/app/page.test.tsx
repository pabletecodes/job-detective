import { renderToString } from "react-dom/server";
import { expect, it } from "vitest";
import HomePage from "./page";

it("renders the home page to a string, with no browser", () => {
  const html = renderToString(<HomePage />);

  expect(html).toContain("Opportunities");
  expect(html).toContain("New research");
});
