# Privacy Policy — SpecPin

**Last updated:** December 20, 2026  

## 1. Overview
**SpecPin** is an Atlassian Forge application for Jira and Confluence that tracks specification version baselines and alerts teams when linked specifications change. SpecPin runs entirely on Atlassian-hosted infrastructure (**Runs on Atlassian**) and never transmits data to external servers.

## 2. Data Stored
SpecPin stores only minimal version metadata and user identifiers inside Atlassian Forge Storage (`storage:app`) and Jira Issue Entity Properties (`specpin`):
* **Pin Metadata:** Jira issue IDs/keys, project IDs, Confluence page IDs, starting/latest version numbers, and timestamps.
* **User Identifiers (`accountId`):** Atlassian account IDs of users who pin baselines, acknowledge updates, or receive nudge comments.

## 3. Data Not Stored
* SpecPin **never** stores or caches Confluence page bodies, attachments, or Jira issue descriptions.
* SpecPin **never** sends data outside Atlassian's cloud boundary.

## 4. Access Control & Deletion
* Read checks execute in the calling user's permission context (`asUser`).
* All stored data lives in your Atlassian site's isolated Forge Storage and is removed when the app is uninstalled.

## 5. Contact
For privacy or support questions, please open an issue at:  
https://github.com
