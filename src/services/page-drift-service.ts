import type { AffectedWorkItem, NudgeResponse, PageDriftResponse } from '../../shared/contract';
import { fetchPageDetails } from '../confluence/client';
import { ProductRequestError, SpecPinError } from '../errors';
import { findPinnedIssues, type BridgeIssue } from '../jira/bridge';
import { notifyAccount } from '../jira/client';
import { isUnfinishedTrackedStatus, normalizeStatusCategory } from '../../shared/verdict';
import { claimNudge, releaseNudgeClaim } from '../storage/pin-store';

const MAX_AFFECTED = 20;

export async function loadPageDrift(pageId: string): Promise<PageDriftResponse> {
  const current = await fetchPageDetails(pageId, 'user');
  if (!current.ok) {
    throw new SpecPinError(current.reason);
  }

  let indexScanTruncated = false;
  let pinned: BridgeIssue[] = [];
  try {
    const found = await findPinnedIssues(pageId, 'user');
    pinned = found.issues;
    indexScanTruncated = found.truncated;
  } catch (error) {
    console.log(`SpecPin byline page ${pageId} Jira lookup failed: ${error instanceof Error ? error.message : 'unknown'}`);
    indexScanTruncated = true;
  }
  const behind = pinned.filter((issue) => current.version > issue.page.pinnedVersion);
  console.log(`SpecPin byline page ${pageId} v${current.version} pinned=${pinned.length} behind=${behind.length} truncated=${indexScanTruncated}`);

  const lookups = behind.map((issue) => {
    if (!isUnfinishedTrackedStatus(normalizeStatusCategory(issue.statusCategory))) {
      return null;
    }
    const ack = issue.assigneeAccountId ? issue.page.acks[issue.assigneeAccountId] : undefined;
    const item: AffectedWorkItem = {
      issueId: issue.issueId,
      pageId,
      issueKey: issue.issueKey,
      summary: issue.summary,
      statusName: issue.statusName,
      assigneeAccountId: issue.assigneeAccountId,
      assigneeName: issue.assigneeName,
      pinnedVersion: issue.page.pinnedVersion,
      currentVersion: current.version,
      versionsBehind: current.version - issue.page.pinnedVersion,
      acknowledged: Boolean(ack && ack.version >= current.version),
      acknowledgedAt: ack?.at ?? null,
      changedAt: null,
    };
    return item;
  });
  const affected = lookups
    .filter((item): item is AffectedWorkItem => item !== null)
    .sort((left, right) => left.issueKey.localeCompare(right.issueKey));
  const visible = affected.slice(0, MAX_AFFECTED);
  const acknowledgedCount = affected.filter((item) => item.acknowledged).length;

  return {
    pageId,
    pageTitle: current.title,
    currentVersion: current.version,
    editorAccountId: current.editorAccountId ?? null,
    editorName: current.editorName ?? null,
    modifiedAt: current.modifiedAt ?? null,
    versionMessage: current.versionMessage ?? null,
    affected: visible,
    affectedCount: affected.length,
    awaitingReviewCount: affected.length - acknowledgedCount,
    acknowledgedCount,
    truncated: affected.length > visible.length,
    unavailableIssues: 0,
    indexScanTruncated,
  };
}

export async function nudgeAffected(pageId: string): Promise<NudgeResponse> {
  const drift = await loadPageDrift(pageId);
  const notified: string[] = [];
  const skipped: string[] = [];
  const alreadyHandled: string[] = [];
  const failures: NudgeResponse['failures'] = [];

  for (const item of drift.affected) {
    if (item.acknowledged) {
      skipped.push(item.issueKey);
      continue;
    }
    if (!item.assigneeAccountId) {
      skipped.push(item.issueKey);
      continue;
    }
    const claimed = await claimNudge(pageId, item.issueId, item.currentVersion, item.assigneeAccountId);
    if (!claimed) {
      alreadyHandled.push(item.issueKey);
      continue;
    }
    const versionLabel = item.versionsBehind === 1 ? '1 version' : `${item.versionsBehind} versions`;
    const message = [
      `"${drift.pageTitle}" changed after ${item.issueKey} started.`,
      `The work is still pinned to v${item.pinnedVersion}. The page is now v${item.currentVersion} (${versionLabel} behind).`,
      'Open the work item and review the specification before continuing.',
    ].join(' ');
    try {
      await notifyAccount(item.issueKey, item.assigneeAccountId, message);
      notified.push(item.issueKey);
    } catch (error) {
      if (error instanceof ProductRequestError && error.status >= 400 && error.status < 500 && error.status !== 408) {
        await releaseNudgeClaim(pageId, item.issueId, item.currentVersion, item.assigneeAccountId);
      }
      failures.push({
        issueKey: item.issueKey,
        reason: error instanceof Error ? error.message : 'Jira did not send the notification.',
      });
    }
  }

  console.log(`SpecPin nudged ${notified.length} assignee(s) for page ${pageId}`);
  return { notified, skipped, alreadyHandled, failures };
}
