# SpecPin — Stop Specification Drift Before It Ships

**A specification-freshness guardrail for Jira, Confluence, and Rovo.**

A Confluence specification changes. The Jira issue does not. Developers may unknowingly continue working from outdated requirements.

SpecPin connects specifications to the work they influence, preserves the original specification version when implementation starts, and surfaces subsequent changes so teams can review them before outdated requirements make it into production.

**Built for Atlassian Codegeist 2026**

[![Watch the SpecPin Demo](https://img.youtube.com/vi/uBPghhDExtI/hqdefault.jpg)](https://youtu.be/uBPghhDExtI)

---

## The Problem

Software specifications evolve throughout development. However, when a requirement changes in Confluence, the Jira issues and development work depending on it do not necessarily reflect that change.

This creates a gap between what was originally agreed upon and what is actually being implemented.

Teams need more than a notification that a document changed. They need to understand which work is potentially affected, who should review it, and whether the latest specification has been acknowledged.

**SpecPin closes this gap by connecting specification changes to the work they may affect.**

## How It Works

1. **Pin the baseline:** When a Jira issue enters In Progress, SpecPin captures the current version of its linked Confluence specifications.
2. **Track changes:** When a Confluence page is updated, SpecPin records the latest observed version without overwriting the original baseline.
3. **Detect drift:** SpecPin evaluates the pinned and latest observed versions when its interfaces or actions are accessed.
4. **Review and acknowledge:** Developers can compare versions and acknowledge that they have reviewed the latest specification. Acknowledgements are tracked individually per user.
5. **Understand the impact:** Project-level visibility and optional Teamwork Graph enrichment help teams identify potentially affected work, contributors, and connected development artifacts.

## Key Features

### Jira Issue Panel

Understand whether the work item is still aligned with its linked specification.

- View the pinned and latest observed specification versions.
- Identify specification drift.
- Open the native Confluence version comparison.
- Review the change and record an individual acknowledgement.
- Track review status without modifying the original baseline.

### Confluence Byline

Understand which Jira work items may be affected by a specification change.

- Discover Jira issues linked to the specification.
- View affected work items and their review status.
- Explore related contributors and development context when Teamwork Graph is available.
- Send targeted review nudges to affected Jira assignees.

### Jira Project Dashboard

Get a project-level overview of specification freshness.

- Monitor baseline coverage and specification freshness.
- Identify affected work items and specifications awaiting review.
- Find in-progress issues without a pinned baseline.
- Explore drift by assignee, specification, and team.
- Access related development context where available.

### Rovo and Atlassian MCP

SpecPin makes specification context accessible to AI agents through three read-only actions, exposed through both the Rovo agent and the Forge MCP module.

| Action | Description |
|---|---|
| `check-spec-current` | Checks whether a Jira issue's linked specification is current. |
| `assess-spec-impact` | Assesses potentially affected work and related context following a specification change. |
| `get-project-drift-summary` | Retrieves a project-level overview of specification drift. |

These actions allow AI agents to retrieve specification status and impact information without modifying baselines, recording acknowledgements, or changing tracking records.

The goal is to provide AI-assisted workflows with specification context before work proceeds against potentially outdated requirements.

## Atlassian Integrations

SpecPin brings together several Atlassian platform capabilities:

| Atlassian Product / Capability | Role in SpecPin |
|---|---|
| **Jira Cloud** | Tracks work-item lifecycle events, displays specification status, provides project-level visibility, and supports review nudges. |
| **Confluence Cloud** | Provides the source of truth for specifications, page versions, and update information. |
| **Atlassian Teamwork Graph** | Enriches impact analysis with team relationships, contributors, and connected development artifacts. |
| **Rovo** | Provides natural-language access to specification checks and impact analysis through a Rovo agent. |
| **Atlassian MCP** | Exposes SpecPin's read-only capabilities as MCP tools. |

**Teamwork Graph availability:** Teamwork Graph enrichment uses optional scopes and may require organization administrator consent. Its results depend on available connected data. Core specification tracking works without it.

---

## Architecture

SpecPin is built natively on Atlassian Forge. Its event-driven architecture captures specification baselines, tracks Confluence page updates, and evaluates specification drift through shared backend logic. The resulting context powers Jira, Confluence, and Rovo/MCP experiences.

```mermaid
flowchart TD
    subgraph UI["1. Atlassian UI Surfaces"]
        A["Jira Issue Context Panel"]
        B["Confluence Content Byline"]
        C["Jira Project Drift Dashboard"]
    end

    subgraph APP["2. Forge Runtime — TypeScript"]
        D["Forge Event Triggers"]
        E["Forge Resolvers"]
        F["Shared Drift Evaluator"]
        G["Rovo Agent & MCP Actions<br/>Read-only"]
    end

    subgraph EVENTS["Event Sources"]
        H["Jira issue enters In Progress"]
        I["Confluence page updated"]
    end

    subgraph DATA["3. Storage & Platform APIs"]
        J["Forge Key-Value Storage"]
        K["Jira REST API"]
        L["Confluence REST API"]
        M["Jira Issue Entity Property"]
        N["Atlassian Teamwork Graph<br/>Optional"]
    end

    H --> D
    I --> D
    D --> K
    D --> L
    D --> J
    D --> M

    A <--> E
    B <--> E
    C <--> E
    E <--> F

    J <--> F
    K <--> F
    L <--> F
    M <--> F

    F --> G

    N -.-> F
    N -.-> B
    N -.-> C
    N -.-> G
```

### Technology Stack

| Layer | Technologies |
|---|---|
| Platform | Atlassian Forge |
| Backend | Node.js 24, TypeScript, Forge Resolvers, Forge Event Triggers |
| Storage | Forge Key-Value Storage, Jira Issue Entity Properties |
| Frontend | React 18, Atlaskit, Forge Custom UI, Vite |
| Atlassian APIs | Jira Cloud REST API, Confluence Cloud REST API |
| Context and AI | Teamwork Graph API, Rovo, Atlassian MCP |
| Testing | Jest, TypeScript |

### Data Flow

**1. Baseline creation**

When a Jira issue transitions into the In Progress status category, a Forge issue-update trigger identifies its linked Confluence specifications and captures their current versions.

SpecPin stores the pinned version and related tracking metadata in Forge Key-Value Storage. A mirrored record is maintained in the Jira issue entity property.

**2. Specification updates**

When a Confluence page is updated, a Forge page-update trigger records its latest observed version. The original pinned baseline remains unchanged.

**3. Drift evaluation**

SpecPin evaluates the pinned version against the latest observed version when its interfaces or actions are accessed. This shared logic keeps the issue panel, Confluence byline, project dashboard, and Rovo/MCP actions consistent.

**4. Review and acknowledgement**

Users can compare specification versions and acknowledge that they have reviewed the latest version. Acknowledgements are tracked per user, issue, and specification. A subsequent page update can make the specification stale again.

**5. Impact enrichment**

When available, Teamwork Graph adds organizational and development context to help identify related teams, contributors, and connected development artifacts.

---

## Getting Started

### Requirements

- An Atlassian Cloud site with Jira and Confluence.
- Node.js 24.
- Atlassian Forge CLI.
- An Atlassian developer account with permission to deploy and install Forge applications.

### Installation

- **Install SpecPin:** [Atlassian Forge Installation Link](https://developer.atlassian.com/console/install/f40bf947-f0e3-48be-9c0b-cba1214e7527?signature=AYABeJoVkMUM0eHOOBXhJJZQe4MAAAADAAdhd3Mta21zAEthcm46YXdzOmttczp1cy13ZXN0LTI6NzA5NTg3ODM1MjQzOmtleS83MDVlZDY3MC1mNTdjLTQxYjUtOWY5Yi1lM2YyZGNjMTQ2ZTcAuAECAQB4CxqLTo9l4lqXuFjNim1xJM%2Bp%2F3TVP9xHS2BrU5DRRucB2poWkYxXDfs3J2%2BguB7TDQAAAH4wfAYJKoZIhvcNAQcGoG8wbQIBADBoBgkqhkiG9w0BBwEwHgYJYIZIAWUDBAEuMBEEDBG2PEJAh5O7U62pFAIBEIA7Gzt%2FTZ3%2FqYhV3CJOyq4XB%2B%2Ff3SYQtjIw8eo0DarFETXa5fLn8b2%2F7j7X5kTLVyeTSymAvjc%2Bd%2F0SPLcAB2F3cy1rbXMAS2Fybjphd3M6a21zOmV1LXdlc3QtMTo3MDk1ODc4MzUyNDM6a2V5LzQ2MzBjZTZiLTAwYzMtNGRlMi04NzdiLTYyN2UyMDYwZTVjYwC4AQICAHi9bVMAkme4qVQX1fQHo6ePw3H40A7cGfz7yrmSfBWMXgH9aAaSNXPOyXQJAflkIJ5dAAAAfjB8BgkqhkiG9w0BBwagbzBtAgEAMGgGCSqGSIb3DQEHATAeBglghkgBZQMEAS4wEQQMNClGL4BTDyJ2Qlp%2FAgEQgDtQIFSwXgw8UWXG%2FCY0I7CPGYF4JNmzSbiQbMxl0NHT0cc3yw1Caz%2Ba1G7dXKuD3iExSphiabU8ACnAiwAHYXdzLWttcwBLYXJuOmF3czprbXM6dXMtZWFzdC0xOjcwOTU4NzgzNTI0MzprZXkvNmMxMjBiYTAtNGNkNS00OTg1LWI4MmUtNDBhMDQ5NTJjYzU3ALgBAgIAeDYASx0XCjkny4iLV6vz%2BKtEGSGT6kdt0QRpkn6D%2FlVEAYfhY3%2FuW0WzEmTRC3Sq5NAAAAB%2BMHwGCSqGSIb3DQEHBqBvMG0CAQAwaAYJKoZIhvcNAQcBMB4GCWCGSAFlAwQBLjARBAxD473dhpFZFNgY5skCARCAO41b82dGR%2BSXDN4cMA62wYs7CYfsuIoeecCkKdpOJM%2BVqyzzGSGcaNyzOkGazBaf2WveWHzZzJM5uzJ%2FAgAAAAAMAAAQAAAAAAAAAAAAAAAAAKfSCZ9jppXP%2BzbyjCNk%2BKP%2F%2F%2F%2F%2FAAAAAQAAAAAAAAAAAAAAAQAAADJAYMDGX2d80byj6nxjQu6BS6I9DhBitIWbCjP5RrTFsqG3IA%2F5yvmjqc6wQE1LGQYYE4tQIr22Fa9pf9sg325PRjY%3D&product=confluence&product=jira)
For local development or self-hosted testing, clone the repository:

```bash
git clone https://github.com/helalifarah/Codegeist_2026.git
cd Codegeist_2026
```

Install dependencies:

```bash
npm ci
npm ci --prefix static/issue-context
```

Run the verification script:

```bash
npm run verify
```

Authenticate with Forge and deploy the application:

```bash
forge login
forge deploy -e production --non-interactive
```

Install the app on your Atlassian Cloud site:

```bash
forge install --upgrade -e production \
  --site <your-site>.atlassian.net \
  --product jira \
  --confirm-scopes \
  --non-interactive
```

```bash
forge install --upgrade -e production \
  --site <your-site>.atlassian.net \
  --product confluence \
  --confirm-scopes \
  --non-interactive
```

Follow the Forge prompts to grant the required permissions.

### Initial Configuration

1. Install SpecPin on Jira and Confluence on the same Atlassian Cloud site.
2. Create a Confluence page containing a software specification.
3. Create a Jira issue representing work based on that specification.
4. Link the Confluence page to the Jira issue using a Jira remote link.
5. Transition the Jira issue into In Progress to establish its baseline.
6. Update the Confluence page to introduce a newer version.
7. Open the Jira issue's SpecPin panel to review the detected drift.

For optional Teamwork Graph enrichment, enable the relevant optional scopes declared in the Forge manifest and obtain any required organization administrator consent.

See [JUDGES.md](JUDGES.md) for a guided testing scenario.

---

## Implementation Details and Limitations

- **Maximum linked specifications:** Up to five Confluence pages are tracked per Jira issue.
- **Project dashboard scope:** Up to 50 in-progress issues are evaluated per project scan.
- **Existing links required:** Confluence specifications must already be linked to Jira issues through Jira remote links. SpecPin does not automatically create these links.
- **Event-driven tracking:** Confluence updates are recorded through Forge events. Drift is evaluated when SpecPin interfaces or actions load; it is not a real-time push notification system.
- **Optional Teamwork Graph:** Enrichment depends on the required permissions and connected data being available.
- **Development artifacts:** Connected pull requests can be surfaced through Teamwork Graph where available. SpecPin does not directly integrate with the Bitbucket API.
- **Retention:** SpecPin does not currently implement automatic retention-based cleanup for resolved issues or deleted Confluence pages.

## Privacy and Data Handling

SpecPin runs on Atlassian Forge and uses Forge Key-Value Storage and Jira issue entity properties for its tracking records.

It stores specification-related metadata and identifiers required for baseline tracking, drift evaluation, and acknowledgements. It does not store Confluence page bodies or Jira issue descriptions as part of its tracking records.

SpecPin does not use external analytics or advertising services.

For more information about data access, processing, storage, and permissions, see the [Privacy Policy](PRIVACY.md).

---

## Project Information

**Project:** SpecPin  
**Event:** Atlassian Codegeist 2026  
**Developer:** Farah Helali

- **GitHub:** https://github.com/helalifarah/Codegeist_2026
- **LinkedIn:** https://linkedin.com/in/farah-helali

**Stop specification drift before it ships.**
