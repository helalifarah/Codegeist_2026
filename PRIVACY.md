# Privacy Policy — SpecPin

**Effective Date:** December 20, 2026  
**App:** SpecPin (Atlassian Forge)  
**Platform:** Jira Cloud & Confluence Cloud

## 1. What SpecPin does

SpecPin is a specification-freshness guardrail for software teams. It connects a Jira work item to the Confluence specification it started from, records the specification's version as a baseline when work begins, and alerts teams when that specification changes — so nobody unknowingly works from outdated requirements.

SpecPin surfaces freshness information in three places:

- **Jira issue context panel** — current vs. pinned version, version drift, a comparison link, and a per-user acknowledge action.
- **Confluence page byline** — affected Jira work items, their contributors, and a targeted nudge action.
- **Jira project drift dashboard** — project-level visibility into which in-progress work is behind its linked specification.

It also exposes a read-only freshness check through the Rovo agent and the Forge MCP tool (`check-spec-current`).

## 2. How it runs (Atlassian only)

SpecPin is built 100% natively on Atlassian Forge (Node.js serverless runtime). All compute, API calls, and persistence run exclusively inside Atlassian's infrastructure:

- **No external backend servers.** SpecPin declares no external egress URLs. Your Jira issues, Confluence pages, version metadata, and identifiers never leave Atlassian Cloud.
- **No third-party analytics, tracking, or advertising.**

## 3. Data SpecPin accesses

When you use SpecPin, it reads the following through the Atlassian REST APIs, scoped by the permissions you grant at install:

- **Jira:** issue status and category, assignee, summary, project, remote links to Confluence pages, issue search (in-progress work), the `specpin` issue entity property, and issue comments (only when SpecPin writes a nudge comment to an affected assignee).
- **Confluence:** page version number, title, last editor account ID, last modified time, and version message; and editor display name via user-profile lookup.
- **Forge Storage:** app-isolated key-value storage for your site.

Reads executed from the UI and resolvers run under the invoking user's context (`asUser()`) and respect your workspace permissions and ACLs. Background triggers (pin-on-start, page-updated) run under the app identity (`asApp()`) within Forge.

## 4. Data SpecPin stores

SpecPin stores only minimal version metadata and identifiers inside your site's isolated Forge Key-Value Storage (`storage:app`) and a mirrored copy in a Jira issue entity property (`specpin`):

- **Pin records:** issue ID/key, Confluence page ID, starting (pinned) version number, timestamps, who pinned it, and the reason (e.g., work started or linked late).
- **Acknowledgements:** per user, per issue, per specification — the version reviewed and when. One person's review does not clear another's.
- **Page-to-issue indexes:** so a Confluence page update can find affected Jira work items without a full scan.
- **Nudge idempotency keys:** so the same notification is not sent repeatedly for the same page, issue, version, and recipient.

The Jira issue entity property mirrors pinned versions and acknowledgements so Confluence can discover pinned issues via JQL.

## 5. Data SpecPin does NOT store

- Confluence page bodies, attachments, or page text/diffs
- Jira issue descriptions or existing comments (other than nudge comments SpecPin writes)
- Passwords, API tokens, or personal payment details
- Any data outside your Atlassian site

## 6. Data retention & deletion

All stored data lives within your Atlassian site's isolated Forge storage tenant.

- Uninstalling SpecPin removes the app's access immediately.
- Site administrators can manage or clear app data through Atlassian Administration.
- SpecPin does not maintain long-term logs of your issue or page content.

## 7. Access control & permissions

SpecPin requests only the scopes it needs to operate: read and write Jira work, read Confluence pages and summaries, read Confluence user profiles, and Forge app storage. It does not request scopes it does not use.

The Rovo agent and MCP tool (`check-spec-current`) are strictly read-only: they never create pins, write acknowledgements, or modify indexes.

## 8. Contact
For privacy or support questions, please open an issue at:  
https://github.com/helalifarah/Codegeist_2026/issues
