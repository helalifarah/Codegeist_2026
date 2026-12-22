# SpecPin — Judge Testing Guide

Thanks for evaluating SpecPin!

SpecPin helps software teams detect when Confluence specifications change after Jira implementation work has started.

## 1. Requirements

- An Atlassian Cloud site with Jira and Confluence.
- SpecPin installed on both products.
- No external accounts or credentials required.

## 2. Quick test scenario

**Step 1 — Create a specification**

Create a Confluence page with a sample software requirement.

**Step 2 — Link it to Jira**

Create a Jira issue and add the Confluence page as a remote link.

**Step 3 — Pin the baseline**

Transition the Jira issue to **In Progress**. SpecPin captures the current Confluence page version.

**Step 4 — Introduce specification drift**

Edit and publish the Confluence page to create a newer version.

**Step 5 — Review the change**

Open the Jira issue's SpecPin panel. Explore the version difference, open the Confluence comparison, and acknowledge the latest version.

**Step 6 — Explore the other surfaces**

- Open the Confluence page to see the SpecPin byline and affected Jira work.
- Open the Jira project page to explore project-level freshness and drift oversight.

## 3. Rovo and MCP

SpecPin exposes three read-only actions:

- `check-spec-current` — Check specification freshness.
- `assess-spec-impact` — Explore the potential impact of a specification change.
- `get-project-drift-summary` — Retrieve project-wide drift information.

These actions can be accessed through the SpecPin Rovo agent and MCP integration.

## 4. Optional Teamwork Graph

Teamwork Graph can enrich the experience with related teams, contributors, and connected development artifacts.

This requires the relevant optional permissions, organization administrator consent where applicable, and connected data. The core workflow works without it.

## 5. What to look for

The key behavior to evaluate is that **the original pinned specification version is preserved** when the Confluence page changes.

Review acknowledgements do not overwrite the baseline. If the specification changes again, the issue can become stale again.

For additional technical details, see the [README](https://github.com/helalifarah/Codegeist_2026/blob/main/README.md) and [Privacy Policy](https://github.com/helalifarah/Codegeist_2026/blob/main/PRIVACY.md).

**Demo:** [Watch the SpecPin walkthrough](https://youtu.be/uBPghhDExtI)
