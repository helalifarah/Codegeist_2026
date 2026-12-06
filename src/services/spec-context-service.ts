import { MAX_LINKED_PAGES, type PageIndexRecord, type PinRecord, type SpecContextResponse } from '../../shared/contract';
import { toSpecCheck, type SpecCheckResponse } from '../../shared/spec-check';
import { extractConfluencePages, type LinkedConfluencePage } from '../../shared/links';
import { withSeenVersion } from '../../shared/page-update';
import { isStartedStatus, overallVerdict, shouldPinOnView, toSpecView } from '../../shared/verdict';
import type { ProductAuth } from '../auth';
import { fetchPageVersion } from '../confluence/client';
import { SpecPinError } from '../errors';
import { fetchIssueIdentity, fetchIssueStatus, fetchRemoteLinks } from '../jira/client';
import { listPinsForPage, readPin, writePin } from '../storage/pin-store';

export interface IssueContext {
  issueId: string;
  issueKey: string;
  projectId?: string;
  accountId?: string;
}

/**
 * The issue trigger pins when work enters In Progress.
 * Opening the panel still pins a started item that has no pin, which covers a page linked after the start.
 * An existing pin is never moved here. Acknowledgement is the only move.
 */
export async function loadSpecContext(issue: IssueContext): Promise<SpecContextResponse> {
  const snapshot = await readWork(issue, 'user');
  const specs = await Promise.all(snapshot.pages.map(async (page) => {
    const [existingPin, current] = await Promise.all([
      readPin(issue.issueId, page.pageId),
      fetchPageVersion(page.pageId, 'user'),
    ]);
    const currentVersion = current.ok ? current.version : null;
    const pin = shouldPinOnView({ started: snapshot.started, pin: existingPin, currentVersion })
      ? await createPin(issue, page, currentVersion as number, snapshot.status.category)
      : existingPin;

    return toSpecView({ page, pin, current, started: snapshot.started });
  }));

  return {
    issueKey: issue.issueKey,
    started: snapshot.started,
    statusName: snapshot.status.name,
    verdict: overallVerdict(specs.map((spec) => spec.state)),
    specs,
    truncated: snapshot.truncated,
    linkedPageCount: snapshot.linkedPageCount,
  };
}

/** Used by the Rovo agent and the MCP tool. Reads as the invoking user and does not move a pin. */
export async function checkIssueSpec(issueKey: string): Promise<SpecCheckResponse> {
  const identity = await fetchIssueIdentity(issueKey, 'user');
  const context = await loadSpecContext({
    issueId: identity.id,
    issueKey: identity.key,
    projectId: identity.projectId,
  });
  return toSpecCheck(context);
}

/**
 * Called by the Confluence page trigger.
 * Records the new version on every pin for that page and leaves pinnedVersion unchanged.
 * A page with no pins is ignored.
 */
export async function recordSeenPageVersion(pageId: string, version: number): Promise<number> {
  const indexed = await listPinsForPage(pageId);
  if (indexed.length === 0) {
    return 0;
  }

  const seenAt = new Date().toISOString();
  const updates = await Promise.all(indexed.map(async ({ pin, index }) => {
    const next = withSeenVersion(pin, version, seenAt);
    if (!next) {
      return false;
    }
    await writePin(next, index);
    return true;
  }));
  const recorded = updates.filter(Boolean).length;
  console.log(`SpecPin recorded page ${pageId} v${version} on ${recorded} pin(s)`);
  return recorded;
}

/** Called by the issue trigger. Reads as the app and does not move an existing pin. */
export async function pinIssueOnStart(issue: IssueContext): Promise<number> {
  const snapshot = await readWork(issue, 'app');
  if (!snapshot.started) {
    return 0;
  }

  const created = await Promise.all(snapshot.pages.map(async (page) => {
    const existing = await readPin(issue.issueId, page.pageId);
    if (existing) {
      return false;
    }
    const current = await fetchPageVersion(page.pageId, 'app');
    if (!current.ok) {
      console.log(`SpecPin could not pin ${issue.issueKey} page ${page.pageId}: ${current.reason}`);
      return false;
    }
    await createPin(issue, page, current.version, snapshot.status.category);
    return true;
  }));

  return created.filter(Boolean).length;
}

export async function acknowledgeSpec(issue: IssueContext, pageId: string): Promise<SpecContextResponse> {
  if (!/^\d+$/.test(pageId)) {
    throw new SpecPinError('That page id is not valid.');
  }

  const links = await fetchRemoteLinks(issue.issueKey);
  const page = extractConfluencePages(links).find((candidate) => candidate.pageId === pageId);
  if (!page) {
    throw new SpecPinError('That Confluence page is not linked to this work item.');
  }

  const current = await fetchPageVersion(pageId);
  if (!current.ok) {
    throw new SpecPinError(current.reason);
  }

  const status = await fetchIssueStatus(issue.issueKey);
  const existing = await readPin(issue.issueId, pageId);
  const acknowledgedAt = new Date().toISOString();
  const latestSeenVersion = Math.max(current.version, existing?.latestSeenVersion ?? current.version);
  const next: PinRecord = {
    issueId: issue.issueId,
    issueKey: issue.issueKey,
    pageId,
    pinnedVersion: current.version,
    pinnedAt: existing?.pinnedAt ?? acknowledgedAt,
    pinnedBy: existing?.pinnedBy ?? issue.accountId ?? 'app',
    reason: 'acknowledged',
    acknowledgedBy: issue.accountId,
    acknowledgedAt,
    latestSeenVersion,
    latestSeenAt: latestSeenVersion === existing?.latestSeenVersion && existing.latestSeenAt
      ? existing.latestSeenAt
      : acknowledgedAt,
  };
  await writePin(next, indexFor(issue, status.category));
  console.log(`SpecPin acknowledged ${issue.issueKey} page ${pageId} at v${current.version}`);

  return loadSpecContext(issue);
}

async function createPin(
  issue: IssueContext,
  page: LinkedConfluencePage,
  version: number,
  statusCategory: PageIndexRecord['statusCategory'],
): Promise<PinRecord> {
  const pin: PinRecord = {
    issueId: issue.issueId,
    issueKey: issue.issueKey,
    pageId: page.pageId,
    pinnedVersion: version,
    pinnedAt: new Date().toISOString(),
    pinnedBy: issue.accountId ?? 'app',
    reason: 'started',
  };
  await writePin(pin, indexFor(issue, statusCategory));
  console.log(`SpecPin pinned ${issue.issueKey} page ${page.pageId} at v${version}`);
  return pin;
}

async function readWork(issue: IssueContext, auth: ProductAuth) {
  const [status, links] = await Promise.all([
    fetchIssueStatus(issue.issueKey, auth),
    fetchRemoteLinks(issue.issueKey, auth),
  ]);
  const pages = extractConfluencePages(links);
  const visible = pages.slice(0, MAX_LINKED_PAGES);
  return {
    status,
    started: isStartedStatus(status.category),
    pages: visible,
    truncated: pages.length > visible.length,
    linkedPageCount: pages.length,
  };
}

function indexFor(issue: IssueContext, statusCategory: PageIndexRecord['statusCategory']): PageIndexRecord {
  return {
    issueId: issue.issueId,
    issueKey: issue.issueKey,
    projectId: issue.projectId,
    statusCategory,
  };
}
