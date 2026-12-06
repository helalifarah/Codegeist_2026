# SpecPin

Forge app that pins the Confluence specification version a Jira work item started from, then shows whether that page has moved.

- Moving a work item to In Progress pins each linked Confluence page at its current version.
- Opening an In Progress work item pins a page that was linked after the start.
- Saving the Confluence page records the new version on those pins. The original pin stays put, so the panel can show **Spec stale**.
- The Confluence byline lists in-progress work still pinned to an older version and can notify only those assignees.
- The Rovo agent and the MCP tool `check-spec-current` return that same verdict before an agent continues work.
- The Jira project page lists in-progress work in that project that is still pinned to an older page, oldest pin first.
- **Acknowledge latest** moves the pin forward.
- Stored data is the page id, version, timestamp, and account id. Page bodies are not stored.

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

Deploy and install from `spec_pin`. Scopes include Confluence and storage, so upgrade an existing install after the first deploy:

```bash
forge deploy
forge install --upgrade
```

Link the specification to the work item with Jira's Confluence page link. A URL pasted only into the description is not read yet.

For local UI reload, run `npm start` in `static/issue-context` and `forge tunnel` in `spec_pin`. The project page tunnels on port 3001 (`npm run start:project`).
