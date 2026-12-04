// A readable, file-safe id from the Job Posting URL, such as `jobs-ashbyhq-com-acme-payments-1234`.
// An Opportunity's id is this same id.
export function jobIdFor(url: string): string {
  const { hostname, pathname } = new URL(url);
  return `${hostname}${pathname}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}
