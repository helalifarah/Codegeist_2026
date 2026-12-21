import type {
  PinRecord,
  ProjectCoverage,
  ProjectDriftRow,
  ProjectPageShare,
  ProjectUnpinnedWork,
  SpecAcknowledgement,
} from './contract';
import { buildCompareUrl } from './links';
import { observedVersion, specState, versionsBehind, type PageReadResult } from './verdict';

/** How many in-progress work items the project page reads on one visit. */
export const MAX_PROJECT_ISSUES = 50;

export interface StartedIssue {
  id: string;
  key: string;
  summary: string;
  assigneeName: string | null;
  assigneeAccountId: string | null;
  statusName: string;
}

export interface ProjectIssueInput extends StartedIssue {
  pins: PinRecord[];
  acknowledgements?: SpecAcknowledgement[];
}

export interface ProjectPageRead {
  pageId: string;
  result: PageReadResult;
}

export function parseStartedSearch(body: unknown): { issues: StartedIssue[]; truncated: boolean } {
  if (!body || typeof body !== 'object') {
    return { issues: [], truncated: false };
  }
  const record = body as {
    issues?: unknown;
    isLast?: unknown;
    total?: unknown;
    startAt?: unknown;
  };
  const issues = Array.isArray(record.issues) ? record.issues.flatMap(readStartedIssue) : [];
  return { issues, truncated: searchIsTruncated(record, issues.length) };
}

export function buildProjectDrift(input: {
  issues: readonly ProjectIssueInput[];
  pages: readonly ProjectPageRead[];
  origin: string | null;
}): {
  rows: ProjectDriftRow[];
  unpinned: ProjectUnpinnedWork[];
  unreadablePages: number;
  verificationUnavailablePages: number;
  coverage: ProjectCoverage;
  pages: ProjectPageShare[];
} {
  const pages = new Map(input.pages.map((page) => [page.pageId, page.result]));
  const rows: ProjectDriftRow[] = [];
  const unpinned: ProjectUnpinnedWork[] = [];
  const unreadable = new Set<string>();
  const unavailable = new Set<string>();
  const coverage: ProjectCoverage = {
    inProgress: input.issues.length,
    synced: 0,
    behind: 0,
    acknowledged: 0,
    awaitingReview: 0,
    noSpec: 0,
    blocked: 0,
  };
  const shares = new Map<string, ProjectPageShare>();

  for (const issue of input.issues) {
    if (issue.pins.length === 0) {
      coverage.noSpec += 1;
      unpinned.push({
        issueId: issue.id,
        issueKey: issue.key,
        summary: issue.summary,
        assigneeName: issue.assigneeName,
        assigneeAccountId: issue.assigneeAccountId,
        statusName: issue.statusName,
      });
      continue;
    }
    let sawStale = false;
    let sawBlocked = false;

    for (const pin of issue.pins) {
      const current = pages.get(pin.pageId) ?? {
        ok: false as const,
        reason: 'SpecPin could not read this page.',
      };
      const currentVersion = observedVersion(current);
      const state = specState({
        started: true,
        pinnedVersion: pin.pinnedVersion,
        currentVersion,
      });
      const title = current.ok && current.title.trim().length > 0 ? current.title : `Page ${pin.pageId}`;
      const share = pageShare(shares, pin.pageId, title);

      if (state === 'unavailable') {
        if (current.ok) {
          continue;
        }
        if (current.blocked) {
          unreadable.add(pin.pageId);
        } else {
          unavailable.add(pin.pageId);
        }
        sawBlocked = true;
        share.blocked += 1;
        continue;
      }
      if (state === 'stale' && currentVersion !== null) {
        sawStale = true;
        share.behind += 1;
        const matchingAcks = issue.acknowledgements?.filter((record) =>
            record.pageId === pin.pageId && record.acknowledgedVersion >= currentVersion) ?? [];
        const acknowledgement = matchingAcks.find((record) => record.accountId === issue.assigneeAccountId)
            ?? matchingAcks[0];
        if (acknowledgement) {
          coverage.acknowledged += 1;
        } else {
          coverage.awaitingReview += 1;
        }
        rows.push({
          issueId: issue.id,
          issueKey: issue.key,
          summary: issue.summary,
          assigneeName: issue.assigneeName,
          assigneeAccountId: issue.assigneeAccountId,
          statusName: issue.statusName,
          pageId: pin.pageId,
          pageTitle: title,
          pinnedVersion: pin.pinnedVersion,
          currentVersion,
          versionsBehind: versionsBehind(pin.pinnedVersion, currentVersion),
          comparisonUrl: input.origin
            ? buildCompareUrl(input.origin, pin.pageId, pin.pinnedVersion, currentVersion)
            : null,
          pinnedAt: pin.pinnedAt,
          changedAt: pin.latestSeenAt ?? null,
          acknowledged: Boolean(acknowledgement),
          acknowledgedAt: acknowledgement?.acknowledgedAt ?? null,
        });
        continue;
      }
      share.synced += 1;
    }

    if (sawBlocked) {
      coverage.blocked += 1;
    } else if (sawStale) {
      coverage.behind += 1;
    } else {
      coverage.synced += 1;
    }
  }

  rows.sort((left, right) => {
    const byAge = left.pinnedAt.localeCompare(right.pinnedAt);
    return byAge !== 0 ? byAge : left.issueKey.localeCompare(right.issueKey);
  });
  unpinned.sort((left, right) => left.issueKey.localeCompare(right.issueKey));
  const pageShares = [...shares.values()].sort((left, right) => {
    if (right.behind !== left.behind) {
      return right.behind - left.behind;
    }
    return left.pageTitle.localeCompare(right.pageTitle);
  });
  const baselinedCount = coverage.synced + coverage.behind;
  coverage.baselineCoveragePct = coverage.inProgress > 0
      ? Math.round((baselinedCount / coverage.inProgress) * 100)
      : null;
  coverage.freshnessPct = baselinedCount > 0
      ? Math.round((coverage.synced / baselinedCount) * 100)
      : null;
  return {
    rows,
    unpinned,
    unreadablePages: unreadable.size,
    verificationUnavailablePages: unavailable.size,
    coverage,
    pages: pageShares,
  };
}

function pageShare(shares: Map<string, ProjectPageShare>, pageId: string, title: string): ProjectPageShare {
  const existing = shares.get(pageId);
  if (existing) {
    if (existing.pageTitle.startsWith('Page ') && !title.startsWith('Page ')) {
      existing.pageTitle = title;
    }
    return existing;
  }
  const created: ProjectPageShare = { pageId, pageTitle: title, synced: 0, behind: 0, blocked: 0 };
  shares.set(pageId, created);
  return created;
}

function readStartedIssue(value: unknown): StartedIssue[] {
  if (!value || typeof value !== 'object') {
    return [];
  }
  const issue = value as {
    id?: unknown;
    key?: unknown;
    fields?: {
      summary?: unknown;
      assignee?: { accountId?: unknown; displayName?: unknown } | null;
      status?: { name?: unknown };
    };
  };
  if (typeof issue.id !== 'string' || typeof issue.key !== 'string') {
    return [];
  }
  const summary = typeof issue.fields?.summary === 'string' ? issue.fields.summary.trim() : '';
  const assignee = issue.fields?.assignee?.displayName;
  const statusName = issue.fields?.status?.name;
  return [{
    id: issue.id,
    key: issue.key,
    summary: summary.length > 0 ? summary : issue.key,
    assigneeName: typeof assignee === 'string' && assignee.trim().length > 0 ? assignee.trim() : null,
    assigneeAccountId: typeof issue.fields?.assignee?.accountId === 'string'
      ? issue.fields.assignee.accountId
      : null,
    statusName: typeof statusName === 'string' && statusName.trim().length > 0 ? statusName.trim() : 'In Progress',
  }];
}

function searchIsTruncated(
  body: { isLast?: unknown; total?: unknown; startAt?: unknown },
  count: number,
): boolean {
  if (typeof body.isLast === 'boolean') {
    return !body.isLast;
  }
  if (typeof body.total === 'number') {
    const startAt = typeof body.startAt === 'number' ? body.startAt : 0;
    return startAt + count < body.total;
  }
  return false;
}
