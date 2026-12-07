# SpecPin

SpecPin is a specification-consistency layer for human and AI software delivery. It connects a Jira work item to the Confluence specification it started from, identifies affected work when that baseline changes, and makes human review visible before an agent proceeds.

- Moving work to In Progress records an immutable starting version for each linked specification.
- A later page version is checked against that baseline. The issue panel, Confluence byline, and project view show affected work and the Jira assignees who need to review it.
- Acknowledgement is per human, per work item, and per specification. It records the reviewed version without changing the original starting baseline; one person's review does not clear another assignee's warning.
- The byline's notification action targets only unacknowledged Jira assignees and is idempotent for each page, issue, version, and recipient.
- The Confluence byline uses a large popup and summarizes affected, awaiting-review, acknowledged, and unverified work before listing unfinished tracked issues (To Do or In Progress); completed issues are excluded.
- The Confluence byline and Jira issue panel show the latest page editor and modification time separately from the affected Jira assignees. This uses Confluence's page-version metadata and user profile lookup; the app requests `read:user:confluence`.
- The Rovo agent and MCP tool `check-spec-current` return a structured `current`, `stale`, `pin_missing`, `inaccessible`, or `error` status. Checks are read-only and fail safely when a specification cannot be verified.
- The Jira project page summarizes affected work, pending reviews, acknowledgements, and missing baselines. It scans at most 50 recently updated in-progress work items per visit and refreshes every 15 seconds while visible, on tab focus, or manually.
- SpecPin reads Confluence page metadata only. Page bodies and text diffs are not stored or analyzed.

## Requirements

[Set up Forge](https://developer.atlassian.com/platform/forge/set-up-forge/), including a development site with Jira and Confluence.

## Scripts

From `spec_pin`:

```bash
npm install
npm run typecheck
npm test
```

From `spec_pin/static/issue-context`:

```bash
npm install
npm run typecheck
npm run build
```

Deploy and install from `spec_pin`. Scopes include Confluence, user-profile metadata, Jira, and storage, so upgrade an existing install after the first deploy and approve the requested permissions:

```bash
forge deploy
forge install --upgrade
```

## GitHub Actions staging deployment

The `Build and deploy Forge app to staging` workflow runs on pushes to `main` and can also be started manually from `main`. It installs both lockfile-based dependency sets, typechecks and tests the backend, builds both UI bundles, lints the Forge manifest, and deploys to Forge's `staging` environment.

Before enabling it, create a GitHub Actions environment named `staging` and add these environment secrets:

- `FORGE_EMAIL`: email for the Atlassian account that can deploy this app.
- `FORGE_API_TOKEN`: an Atlassian API scoped token for that account.

The workflow explicitly approves Forge's `MAJOR_VERSION_RULE` during lint and deploy so approved scope changes (such as `read:user:confluence`) can deploy non-interactively to staging. It does not install or upgrade the app on an Atlassian site; perform that separately after deployment if the app's scopes changed.

Link the specification to the work item with Jira's Confluence page link. A URL pasted only into the description is not read yet.

For local UI reload, run `npm start` in `static/issue-context` and `forge tunnel` in `spec_pin`. The project page tunnels on port 3001 (`npm run start:project`).
