# SpecPin — Judge Testing Guide

Thanks for evaluating SpecPin!

SpecPin helps software teams detect specification drift by connecting evolving Confluence requirements to Jira work, affected teams, and connected development artifacts. It preserves the original specification baseline, surfaces changes, and brings human review and AI-assisted specification awareness into the development workflow.

## 1. Requirements

- An Atlassian Cloud site with Jira and Confluence.
- SpecPin installed on both products.
- No external accounts or credentials required.

## 2. Quick test scenario

**Step 1 — Create a specification**

Create a Confluence page containing a sample software requirement.

**Step 2 — Link it to Jira**

Create a Jira issue and add the Confluence page as a remote link.

**Step 3 — Pin the baseline**

Transition the Jira issue to **In Progress**. SpecPin captures the current Confluence page version as the implementation baseline.

**Step 4 — Introduce specification drift**

Edit and publish the Confluence page to create a newer version.

**Step 5 — Review the change**

Open the Jira issue's SpecPin panel. Explore the detected version change, open the native Confluence comparison, and acknowledge the latest specification version.

**Step 6 — Explore the other surfaces**

- Open the Confluence page to see the SpecPin byline and potentially affected Jira work.
- Open the Jira project page to explore project-level specification freshness, drift visibility, and review status.

## 3. Rovo and MCP

SpecPin exposes three read-only actions:

- `check-spec-current` — Check whether a Jira issue's linked specifications are current.
- `assess-spec-impact` — Explore potentially affected work and the impact of specification changes.
- `get-project-drift-summary` — Retrieve project-wide specification drift and review information.

These actions are accessible through the SpecPin Rovo agent and MCP integration, making specification intelligence available to both users and AI-assisted workflows.

The actions provide information only; they do not modify baselines or acknowledge specification changes.

## 4. Optional Teamwork Graph

Teamwork Graph can enrich impact analysis with related teams, contributors, and connected development artifacts, including pull requests and other available development context.

This requires the relevant optional permissions, organization administrator consent where applicable, and connected data.

**The core specification tracking and drift detection workflow works without Teamwork Graph.** This integration provides additional organizational and development context.

## 5. What to look for

The key behavior to evaluate is that **the original pinned specification version is preserved when the Confluence page changes.**

Pay particular attention to:

- The baseline remains unchanged after subsequent Confluence edits.
- The latest observed version reflects published changes.
- Drift is surfaced against the original baseline.
- Review acknowledgements are tracked per user.
- Acknowledgements do not overwrite the baseline.
- A further specification change makes the previous acknowledgement stale again.

These behaviors demonstrate how SpecPin maintains specification accountability throughout implementation rather than simply displaying the latest document version.

## 6. Additional resources

For further technical details, see the [README](https://github.com/helalifarah/Codegeist_2026/blob/main/README.md) and [Privacy Policy](https://github.com/helalifarah/Codegeist_2026/blob/main/PRIVACY.md).

**Demo:** [Watch the SpecPin walkthrough](https://youtu.be/uBPghhDExtI)
