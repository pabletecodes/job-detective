# A local UI with a separate data directory runs the engine first

The first way to run the engine against the job seeker's private data is a local web app, started with `npm run ui` from this repo, that reads and writes `DATA_DIR`: a local clone of the private data repo, outside this checkout. This sits next to ADR 0003 and does not contradict it: the Profile, Reports and Traces still live only in the private repo and never enter this public one. The reusable GitHub Action stays the later path for running Research Runs from the private repo, and nothing about it changes. The job seeker meets Job Postings at random during the day, at their laptop, and wants a Report on the spot without a commit, a dispatch and a wait for CI.

## Considered Options

- **Running through the GitHub Action now**: keeps one path, but every Research Run needs a workflow dispatch and a CI wait, and there is still no place to list, read and re-run Research Runs. Kept as the later path.
- **Keeping data gitignored inside this repo**: simpler to set up, but one slip publishes real people's names. ADR 0003 already rejected it.
