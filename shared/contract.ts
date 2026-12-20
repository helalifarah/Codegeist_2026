/** Shared by the Forge resolver and the issue-context UI. No Forge or DOM imports. */

export const MAX_LINKED_PAGES = 5;

/** Jira status category keys. In Progress is `indeterminate`. */
export type StatusCategoryKey = 'new' | 'indeterminate' | 'done' | 'unknown';

export type SpecState = 'current' | 'stale' | 'unavailable' | 'not_started';

export type OverallVerdict = 'empty' | 'current' | 'stale' | 'unavailable' | 'not_started';

/**
 * Why the pin sits where it does.
 * `linked_late` is reserved for a page attached after work already started.
 */
export type PinReason = 'started' | 'linked_late' | 'acknowledged';

/** Metadata only. Page bodies are never stored. */
export interface PinRecord {
  issueId: string;
  issueKey: string;
  pageId: string;
  /** Immutable baseline version captured when this work first started. */
  readonly pinnedVersion: number;
  pinnedAt: string;
  /** Atlassian account id of the user who caused the pin, or `app` for a trigger. */
  pinnedBy: string;
  reason: PinReason;
  /** Newest version seen by the page-update trigger. The pin itself stays put. */
  latestSeenVersion?: number;
  latestSeenAt?: string;
}

/** A human's review of one specification for one work item. */
export interface SpecAcknowledgement {
  issueId: string;
  pageId: string;
  accountId: string;
  acknowledgedVersion: number;
  acknowledgedAt: string;
}

/** Reverse index so a later page-update trigger can find work items without a full scan. */
export interface PageIndexRecord {
  issueId: string;
  issueKey: string;
  projectId?: string;
  statusCategory: StatusCategoryKey;
}

export interface SpecView {
  pageId: string;
  title: string;
  url: string;
  state: SpecState;
  pinnedVersion: number | null;
  currentVersion: number | null;
  latestSeenVersion: number | null;
  versionsBehind: number;
  acknowledgedVersion: number | null;
  acknowledged: boolean;
  comparisonUrl: string | null;
  editorAccountId: string | null;
  editorName: string | null;
  modifiedAt: string | null;
  versionMessage: string | null;
  unavailableKind: 'inaccessible' | 'error' | null;
  unavailableReason: string | null;
  acknowledgedAt: string | null;
}

export interface SpecContextResponse {
  issueKey: string;
  started: boolean;
  statusName: string;
  verdict: OverallVerdict;
  specs: SpecView[];
  truncated: boolean;
  linkedPageCount: number;
}

export interface AcknowledgePayload {
  pageId: string;
}

export interface AffectedWorkItem {
  issueId: string;
  pageId: string;
  issueKey: string;
  summary: string;
  statusName: string;
  assigneeAccountId: string | null;
  assigneeName: string | null;
  pinnedVersion: number;
  currentVersion: number;
  versionsBehind: number;
  acknowledged: boolean;
  acknowledgedAt: string | null;
  changedAt: string | null;
}

export interface PageDriftResponse {
  pageId: string;
  pageTitle: string;
  currentVersion: number;
  editorAccountId: string | null;
  editorName: string | null;
  modifiedAt: string | null;
  versionMessage: string | null;
  affected: AffectedWorkItem[];
  affectedCount: number;
  awaitingReviewCount: number;
  acknowledgedCount: number;
  truncated: boolean;
  unavailableIssues: number;
  indexScanTruncated: boolean;
}

export interface NudgeResponse {
  notified: string[];
  skipped: string[];
  alreadyHandled: string[];
  failures: Array<{ issueKey: string; reason: string }>;
}

/** In-progress work grouped by how it sits against its linked specification. */
export interface ProjectCoverage {
  inProgress: number;
  synced: number;
  behind: number;
  acknowledged: number;
  awaitingReview: number;
  noSpec: number;
  blocked: number;
}

/** How many in-progress work items share one Confluence page, and whether they still match it. */
export interface ProjectPageShare {
  pageId: string;
  pageTitle: string;
  synced: number;
  behind: number;
  blocked: number;
}

/** In-progress work with no saved starting-version baseline. */
export interface ProjectUnpinnedWork {
  issueId: string;
  issueKey: string;
  summary: string;
  assigneeName: string | null;
  assigneeAccountId: string | null;
  statusName: string;
}

/** One stale specification on an in-progress work item. */
export interface ProjectDriftRow {
  issueId: string;
  issueKey: string;
  summary: string;
  assigneeName: string | null;
  assigneeAccountId: string | null;
  statusName: string;
  pageId: string;
  pageTitle: string;
  pinnedVersion: number;
  currentVersion: number;
  versionsBehind: number;
  comparisonUrl: string | null;
  pinnedAt: string;
  changedAt: string | null;
  acknowledged: boolean;
  acknowledgedAt: string | null;
  teams?: ProjectTeamRef[];
  pullRequests?: ProjectPullRequestRef[];
}

export interface ProjectDriftResponse {
  projectKey: string;
  rows: ProjectDriftRow[];
  unpinned: ProjectUnpinnedWork[];
  coverage: ProjectCoverage;
  pages: ProjectPageShare[];
  scannedIssues: number;
  truncated: boolean;
  unreadablePages: number;
  verificationUnavailablePages: number;
}

// ---------------------------------------------------------------------------
// Teamwork Graph impact graph (optional, Forge Preview).
// These types describe graph-derived context ONLY. They are NEVER the source of
// truth for freshness — SpecPin's pins and acknowledgements (Forge KVS) remain
// the source of truth. Graph calls degrade gracefully to empty results.
// ---------------------------------------------------------------------------

export type GraphObjectAri = string;

/** A development artifact (PR, branch, commit, repository, build, deployment)
 *  linked to a work item via Teamwork Graph. `type` is normalized from __typename. */
export interface DevelopmentArtifact {
  id: GraphObjectAri;
  type: 'pull-request' | 'branch' | 'commit' | 'repository' | 'build' | 'deployment';
  title?: string | null;
  name?: string | null;
  containerId?: GraphObjectAri | null; // e.g. repository id for a pull request
  url?: string | null;
  workItemAri: GraphObjectAri;
}

/** A pull request linked to a repository. */
export interface PullRequestRef extends DevelopmentArtifact {
  type: 'pull-request';
  repositoryName?: string | null;
}

/** Team membership discovered via Teamwork Graph (atlassianUserInTeams / teamsBySpace). */
export interface TeamMembership {
  teamId: GraphObjectAri;
  teamName: string | null;
  memberAccountId: string;
}

/** A Confluence page contributor discovered via Teamwork Graph (confluencePageContributors). */
export interface PageContributor {
  accountId: string;
  displayName: string | null;
  role?: 'author' | 'contributor' | 'viewer' | null;
}

/** Freshness truth for one work item, sourced from SpecPin KVS (pins / acks). */
export interface ImpactFreshnessContext {
  issueId: string;
  issueKey: string;
  summary: string | null;
  statusName: string | null;
  assigneeAccountId: string | null;
  assigneeName: string | null;
  pinnedVersion: number;
  currentVersion: number | null;
  acknowledged: boolean;
  acknowledgedAt: string | null;
}

/** One work item enriched with graph-derived context. */
export interface ImpactedWorkItem {
  issueId: string;
  issueKey: string;
  summary: string | null;
  statusName: string | null;
  assigneeAccountId: string | null;
  assigneeName: string | null;
  pinnedVersion: number;
  currentVersion: number | null;
  versionsBehind: number;
  acknowledged: boolean;
  acknowledgedAt: string | null;
  developmentArtifacts: DevelopmentArtifact[];
  pullRequests: PullRequestRef[];
  teams: TeamMembership[];
  contributors: PageContributor[];
}

/** Specification-level impact: freshness truth + graph context. */
export interface ImpactAssessment {
  specification: {
    pageId: string;
    pageTitle: string;
    pinnedVersion: number;
    currentVersion: number | null;
    versionsBehind: number;
    changedAt: string | null;
  };
  impactedWork: ImpactedWorkItem[];
  affectedTeams: TeamMembership[];
  affectedContributors: PageContributor[];
  totalDevelopmentArtifacts: number;
  totalPullRequests: number;
  recommendation: string;
  graphAvailable: boolean;
}
/** An Atlassian team associated with drifted work (derived from Teamwork Graph). */
export interface ProjectTeamRef {
  teamId: GraphObjectAri;
  teamName: string | null;
}

/** One stale specification on an in-progress work item. */
export interface ProjectDriftRow {
  issueId: string;
  issueKey: string;
  summary: string;
  assigneeName: string | null;
  assigneeAccountId: string | null;
  statusName: string;
  pageId: string;
  pageTitle: string;
  pinnedVersion: number;
  currentVersion: number;
  versionsBehind: number;
  comparisonUrl: string | null;
  pinnedAt: string;
  changedAt: string | null;
  acknowledged: boolean;
  acknowledgedAt: string | null;
  /** Atlassian teams the assignee belongs to (optional Teamwork Graph enrichment). */
  teams?: ProjectTeamRef[];
}

export interface ProjectDriftResponse {
  projectKey: string;
  rows: ProjectDriftRow[];
  unpinned: ProjectUnpinnedWork[];
  coverage: ProjectCoverage;
  pages: ProjectPageShare[];
  scannedIssues: number;
  truncated: boolean;
  unreadablePages: number;
  verificationUnavailablePages: number;
  /** Deduplicated teams across drifted rows (optional Teamwork Graph enrichment). */
  affectedTeams?: ProjectTeamRef[];
  /** True only when at least one Teamwork Graph lookup succeeded (live or cached). */
  graphAvailable?: boolean;
}
export interface ProjectPullRequestRef {
  id: string;
  title?: string | null;
  url?: string | null;
  state?: string | null;
}
