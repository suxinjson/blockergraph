# BlockerGraph — Privacy Policy

Last updated: 2026-12-12

BlockerGraph is an Atlassian Forge app that runs entirely on Atlassian's
platform ("Runs on Atlassian"). It computes a release-risk report from the
issue links in your Jira site.

## What data the app accesses

With the installing user's permissions, the app reads:

- Jira issues in the project and fixVersion you ask about: issue keys,
  summaries, statuses, assignees, fixVersions, and "blocks / is blocked by"
  issue links.
- Confluence page metadata (titles and links) where needed to detect missing
  documentation for a release.
- Basic user and team information (display names) to attribute blocking work.

Access is read-only. The app never creates, edits, or deletes issues, pages,
or any other content.

## What the app does with the data

- Analysis happens inside Forge functions on Atlassian infrastructure.
- Results (risk score, critical path, bottleneck and stale-blocker lists)
  are shown only inside your site: the BlockerGraph global page, the issue
  panel, and the BlockerGraph Rovo agent's answers.
- The app makes no network calls to any server outside Atlassian. There is
  no analytics, no tracking, and no advertising.
- The app does not sell, share, or transfer your data to any third party.
- The app does not persist copies of your issue data outside Atlassian
  Forge; uninstalling the app removes its access immediately.

## Personal data

Assignee display names may appear in reports (for example, to show who owns
a blocking issue). These names are read from your site at request time and
displayed only to users of your site. No personal data is collected for the
developer's own purposes.

## Contact

Questions about this policy: open an issue in this repository.
