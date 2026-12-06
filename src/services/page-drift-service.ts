import type { AffectedWorkItem, NudgeResponse, PageDriftResponse } from '../../shared/contract';
import { countsAsStoredDrift } from '../../shared/verdict';
import { fetchPageVersion } from '../confluence/client';
import { SpecPinError } from '../errors';
import { fetchIssueBrief, notifyAccount } from '../jira/client';
import { listPinsForPage, writePin } from '../storage/pin-store';

const MAX_AFFECTED = 20;

export async function loadPageDrift(pageId: string): Promise<PageDriftResponse> {
  const current = await fetchPageVersion(pageId, 'user');
  if (!current.ok) {
    throw new SpecPinError(current.reason);
  }

  const indexed = await listPinsForPage(pageId);
  const behind = indexed.filter(({ pin }) => current.version > pin.pinnedVersion);
  const visible = behind.slice(0, MAX_AFFECTED);
  const rows = await Promise.all(visible.map(async ({ pin, index }) => {
    const issue = await fetchIssueBrief(pin.issueId, 'user');
    if (!issue || issue.category === 'done') {
      if (issue?.category === 'done' && index.statusCategory !== 'done') {
        await writePin(pin, { ...index, statusCategory: 'done' });
      }
      return null;
    }
    const item: AffectedWorkItem = {
      issueKey: issue.key,
      summary: issue.summary,
      assigneeAccountId: issue.assigneeAccountId,
      assigneeName: issue.assigneeName,
      pinnedVersion: pin.pinnedVersion,
      currentVersion: current.version,
      versionsBehind: current.version - pin.pinnedVersion,
    };
    return item;
  }));

  return {
    pageId,
    pageTitle: current.title,
    currentVersion: current.version,
    affected: rows.filter((item): item is AffectedWorkItem => item !== null)
      .sort((left, right) => left.issueKey.localeCompare(right.issueKey)),
    truncated: behind.length > visible.length,
  };
}

export async function nudgeAffected(pageId: string): Promise<NudgeResponse> {
  const drift = await loadPageDrift(pageId);
  const notified: string[] = [];
  const skipped: string[] = [];
  const failures: NudgeResponse['failures'] = [];

  for (const item of drift.affected) {
    if (!item.assigneeAccountId) {
      skipped.push(item.issueKey);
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
      failures.push({
        issueKey: item.issueKey,
        reason: error instanceof Error ? error.message : 'Jira did not send the notification.',
      });
    }
  }

  console.log(`SpecPin nudged ${notified.length} assignee(s) for page ${pageId}`);
  return { notified, skipped, failures };
}

export async function storedDriftCount(pageId: string): Promise<number> {
  const indexed = await listPinsForPage(pageId);
  return indexed.filter(({ pin, index }) => countsAsStoredDrift({
    pinnedVersion: pin.pinnedVersion,
    latestSeenVersion: pin.latestSeenVersion,
    statusCategory: index.statusCategory,
  })).length;
}
