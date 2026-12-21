import { MAX_LINKED_PAGES, type PageIndexRecord, type PinRecord, type SpecContextResponse } from '../../shared/contract';
import { toSpecCheck, type SpecCheckResponse } from '../../shared/spec-check';
import { extractConfluencePages, type LinkedConfluencePage } from '../../shared/links';
import { withSeenVersion } from '../../shared/page-update';
import { isStartedStatus, overallVerdict, shouldPinOnView, toSpecView } from '../../shared/verdict';
import type { ProductAuth } from '../auth';
import { fetchPageDetails, fetchPageVersion } from '../confluence/client';
import { SpecPinError } from '../errors';
import { mirrorPin } from '../jira/bridge';
import { fetchIssueIdentity, fetchIssueStatus, fetchRemoteLinks } from '../jira/client';
import {
  listPinsForPage,
  readAcknowledgement,
  readPin,
  writePageIndex,
  writeAcknowledgement,
  writePinIfMissing,
  writePin, deletePin, listPinsForIssue,
} from '../storage/pin-store';

export interface IssueContext {
  issueId: string;
  issueKey: string;
  projectId?: string;
  accountId?: string;
}

/**
 * The issue trigger pins when work enters In Progress.
 * Opening the panel still pins a started item that has no pin, which covers a page linked after the start.
 * The starting version is immutable; human acknowledgements are stored separately per user.
 */
export async function loadSpecContext(
  issue: IssueContext,
  options: { pinMissing?: boolean; reconcileIndex?: boolean } = {},
): Promise<SpecContextResponse> {
  const pinMissing = options.pinMissing ?? true;
  const snapshot = await readWork(issue, 'user');
  const linkedPageIds = new Set(snapshot.pages.map((page) => page.pageId));
  const storedPins = await listPinsForIssue(issue.issueId);
  await Promise.all(
      storedPins
          .filter((pin) => !linkedPageIds.has(pin.pageId))
          .map((stalePin) => deletePin(issue.issueId, stalePin.pageId)),
  );
  const reconcileIndex = options.reconcileIndex ?? true;
  const specs = await Promise.all(snapshot.pages.map(async (page) => {
    const [existingPin, current] = await Promise.all([
      readPin(issue.issueId, page.pageId),
      fetchPageDetails(page.pageId, 'user'),
    ]);
    const currentVersion = current.ok ? current.version : null;
    let pin = existingPin;
    if (pinMissing && shouldPinOnView({ started: snapshot.started, pin, currentVersion })) {
      pin = (await createPin(issue, page, currentVersion as number, snapshot.status.category)).pin;
    } else if (pin && reconcileIndex) {
      await writePageIndex(page.pageId, indexFor(issue, snapshot.status.category));
      console.log(`SpecPin reconciled page index for ${issue.issueKey} page ${page.pageId}`);
    }

    const acknowledgement = await readAcknowledgement(issue.issueId, page.pageId, issue.accountId);
    if (pin && reconcileIndex) {
      await mirrorPin(pin, acknowledgement);
    }
    return toSpecView({ page, pin, current, started: snapshot.started, acknowledgement });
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

/** Used by Rovo and MCP. Reads as the caller, checks the assignee's acknowledgement, and never writes. */
export async function checkIssueSpec(issueKey: string): Promise<SpecCheckResponse> {
  const identity = await fetchIssueIdentity(issueKey, 'user');
  const context = await loadSpecContext({
    issueId: identity.id,
    issueKey: identity.key,
    projectId: identity.projectId,
    accountId: identity.assigneeAccountId,
  }, { pinMissing: false, reconcileIndex: false });
  return toSpecCheck(context);
}

/**
 * Called by the Confluence page trigger.
 * Records the new version on every pin for that page and leaves pinnedVersion unchanged.
 * A page with no pins is ignored.
 */
export async function recordSeenPageVersion(pageId: string, version: number): Promise<number> {
  const { pins: indexed, indexScanTruncated } = await listPinsForPage(pageId, { recoverMissingIndex: true });
  if (indexed.length === 0) {
    if (indexScanTruncated) {
      console.log(`SpecPin page event page ${pageId} v${version}: no pins found via reverse index, verification incomplete`);
    }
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
      await writePageIndex(page.pageId, indexFor(issue, snapshot.status.category));
      await mirrorPin(existing);
      return false;
    }
    const current = await fetchPageVersion(page.pageId, 'app');
    if (!current.ok) {
      console.log(`SpecPin could not pin ${issue.issueKey} page ${page.pageId}: ${current.reason}`);
      return false;
    }
    const result = await createPin(issue, page, current.version, snapshot.status.category);
    return result.created;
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
  if (!issue.accountId) {
    throw new SpecPinError('SpecPin could not identify your account to record this acknowledgement.');
  }

  const current = await fetchPageVersion(pageId);
  if (!current.ok) {
    throw new SpecPinError(current.reason);
  }

  const status = await fetchIssueStatus(issue.issueKey);
  const existing = await readPin(issue.issueId, pageId);
  if (!existing) {
    throw new SpecPinError('This specification has no pinned starting version to acknowledge.');
  }
  const acknowledgedAt = new Date().toISOString();
  const acknowledgement = {
    issueId: issue.issueId,
    pageId,
    accountId: issue.accountId,
    acknowledgedVersion: current.version,
    acknowledgedAt,
  };
  await writeAcknowledgement(acknowledgement);
  await writePageIndex(pageId, indexFor(issue, status.category));
  await mirrorPin(existing, acknowledgement);
  console.log(`SpecPin ${issue.issueKey} acknowledgement recorded at v${current.version} for one user`);

  return loadSpecContext(issue);
}

async function createPin(
  issue: IssueContext,
  page: LinkedConfluencePage,
  version: number,
  statusCategory: PageIndexRecord['statusCategory'],
): Promise<{ pin: PinRecord; created: boolean }> {
  const pin: PinRecord = {
    issueId: issue.issueId,
    issueKey: issue.issueKey,
    pageId: page.pageId,
    pinnedVersion: version,
    pinnedAt: new Date().toISOString(),
    pinnedBy: issue.accountId ?? 'app',
    reason: 'started',
  };
  const created = await writePinIfMissing(pin, indexFor(issue, statusCategory));
  if (!created) {
    const existing = await readPin(issue.issueId, page.pageId);
    if (!existing) {
      throw new SpecPinError(`SpecPin could not confirm the starting version for ${issue.issueKey}.`);
    }
    await mirrorPin(existing);
    return { pin: existing, created: false };
  }
  await mirrorPin(pin);
  console.log(`SpecPin pinned ${issue.issueKey} page ${page.pageId} at v${version}`);
  return { pin, created: true };
}
export async function pinSpecBaseline(issue: IssueContext, pageId: string): Promise<SpecContextResponse> {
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
  if (!existing) {
    await createPin(issue, page, current.version, status.category);
  }

  return loadSpecContext(issue, { pinMissing: true, reconcileIndex: true });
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
