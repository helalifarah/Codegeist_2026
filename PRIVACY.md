# Privacy Policy — SpecPin

**Last updated:** December 22, 2026  
**App:** SpecPin  
**Platform:** Atlassian Forge (Jira Cloud and Confluence Cloud)

## 1. Overview
SpecPin helps software teams keep Jira work items aligned with their Confluence specifications. When work begins, it records the current specification version as a baseline. If the specification changes, SpecPin surfaces the difference and helps teams review potentially affected work.

SpecPin operates within Atlassian Forge and uses Atlassian APIs and platform capabilities to provide its functionality.

## 2. Data SpecPin accesses
Depending on the features used and the permissions granted during installation, SpecPin may access the following information:

### Jira Cloud
- Issue IDs, keys, summaries, statuses, and status categories.
- Assignees and project information.
- Remote links to Confluence pages.
- The SpecPin issue entity property.
- In-progress issues used for project-level reporting.

### Confluence Cloud
- Page IDs, titles, version numbers, version messages, and modification timestamps.
- Editor account identifiers and, where available, editor display names.

### Atlassian Teamwork Graph (optional)
Depending on the permissions granted and available connected data, SpecPin may access:

- Team and user relationships.
- Confluence page contributor information.
- Connected development artifacts, including pull requests, branches, commits, and repositories.
- Related Jira work items and Confluence pages.

Teamwork Graph enrichment depends on the relevant permissions, organization administrator consent where required, and the availability of connected data.

## 3. Data SpecPin stores
SpecPin uses Forge Key-Value Storage (`storage:app`) and a Jira issue entity property (`specpin`) to maintain the information required for specification tracking. This includes:

- **Specification baselines:** Jira issue IDs, Confluence page IDs, pinned version numbers, timestamps, and pinning metadata.
- **Latest observed versions:** The most recently observed Confluence version and related update metadata.
- **Acknowledgements:** User identifiers, issue and page references, reviewed versions, and acknowledgement timestamps.
- **Page-to-issue indexes:** References used to locate Jira work items affected by a Confluence update.
- **Notification tracking:** Identifiers used to prevent duplicate nudge comments.

SpecPin does not store Confluence page bodies or Jira issue descriptions as part of its specification-tracking records.

## 4. How SpecPin uses the data
SpecPin uses the information it accesses to:
- Record the specification version associated with a Jira issue when work begins.
- Detect and display changes between the pinned version and the latest observed version.
- Identify potentially affected Jira work items.
- Display specification freshness and review status in Jira and Confluence.
- Record per-user acknowledgements.
- Provide project-level drift summaries.
- Send targeted Jira comments when a user initiates a nudge action.
- Enrich impact analysis with connected development context, including teams, contributors, repositories, branches, commits, and pull requests, where available through Teamwork Graph.

SpecPin's Rovo agent and MCP actions (`check-spec-current`, `assess-spec-impact`, `get-project-drift-summary`) provide read-only access to specification status and impact information. They do not create baselines, acknowledge changes, or modify tracking records.

## 5. Data SpecPin does not collect
SpecPin does not intentionally collect or store:
- Confluence page body content, attachments, or page diffs.
- Jira issue descriptions or the contents of existing comments.
- Passwords, API tokens, or payment information.
- Data for advertising or third-party analytics.

When a user initiates a nudge, SpecPin creates a Jira comment as the app. This is an app-authored comment, not a comment posted as the user's personal account.

## 6. Data storage and retention
SpecPin runs on Atlassian Forge. Its application records are stored using Forge Key-Value Storage and Jira issue entity properties. SpecPin does not operate an independently hosted application backend or external database, and its Forge manifest does not declare external egress destinations.

SpecPin currently does not implement automatic retention-based deletion or dedicated cleanup of tracking records when an issue is resolved or a Confluence page is deleted. Consequently, some stored metadata may remain until the relevant app data is removed through supported Atlassian mechanisms.

Uninstalling the app stops its operation and access to the site's data. It should not be interpreted as a guarantee that all previously stored records are immediately erased.

## 7. Permissions and access control

SpecPin requests Atlassian permissions required for its Jira, Confluence, Forge Storage, and optional Teamwork Graph functionality.

User-initiated reads use the invoking user's Atlassian context and are subject to their permissions. Background event triggers use the Forge app identity and the permissions granted to the app.

Some permissions allow SpecPin to create Jira comments when a user initiates a nudge action. These comments are authored by the app.

Optional Teamwork Graph functionality requires additional scopes and may require organization administrator approval. Access to connected development artifacts and organizational relationships depends on the permissions granted and the data available within the Atlassian organization.

## 8. Third-party services
SpecPin does not use external analytics, advertising, or independently hosted backend services. Its core functionality relies on Atlassian Forge and Atlassian platform APIs.

## 9. Contact
For privacy questions, support requests, or concerns about SpecPin, please open an issue in the project repository:  
https://github.com/helalifarah/Codegeist_2026/issues
