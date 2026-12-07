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
