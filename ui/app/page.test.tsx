import { renderToString } from "react-dom/server";
import { expect, it } from "vitest";
import HomePage from "./page";
import { QueryProvider } from "./query-provider";

it("renders the home page to a string, with no browser", () => {
  const html = renderToString(
    <QueryProvider>
      <HomePage />
    </QueryProvider>,
  );

  expect(html).toContain("Opportunities");
  expect(html).toContain("New opportunity");
  expect(html).toContain('href="/profile"');
});
