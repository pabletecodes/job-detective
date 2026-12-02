# No logged-in access to LinkedIn or X

The agent reaches LinkedIn and X only through search results and public pages: never with the job seeker's account, never with an automated browser, and never through APIs that resell LinkedIn data. When a site blocks a request we don't retry or work around it; we note it in the Research Result and carry on. Information that is only visible with a session (such as "Meet the hiring team") comes in as Extra Context, which the job seeker pastes by hand.

## Considered Options

- **Scraping with the job seeker's account, or browser automation**: would find far more Contacts, but risks getting the account banned, and the account is worth more than any single Report.
- **Third-party LinkedIn data APIs**: they work by breaking LinkedIn's terms of service, and they cost money on every run.
