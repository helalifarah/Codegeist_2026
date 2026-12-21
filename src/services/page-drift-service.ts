import type { AffectedWorkItem, NudgeResponse, PageDriftResponse } from '../../shared/contract';
import { fetchPageDetails } from '../confluence/client';
import { ProductRequestError, SpecPinError } from '../errors';
import { findPinnedIssues, type BridgeIssue } from '../jira/bridge';
import { fetchIssueBrief, fetchRemoteLinks, notifyAccount } from '../jira/client';
import { isUnfinishedTrackedStatus, normalizeStatusCategory } from '../../shared/verdict';
import { claimNudge, deletePin, listPinsForPage, readAcknowledgement, releaseNudgeClaim } from '../storage/pin-store';
import { extractConfluencePages } from '../../shared/links';

const MAX_AFFECTED = 20;

export async function loadPageDrift(pageId: string, viewerAccountId?: string): Promise<PageDriftResponse> {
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

  // Fallback to KVS reverse index if Jira property search failed or returned nothing
  if (pinned.length === 0) {
    const kvsResult = await listPinsForPage(pageId, { recoverMissingIndex: true });
    if (kvsResult.pins.length > 0) {
      indexScanTruncated = kvsResult.indexScanTruncated;
      const recovered = await Promise.all(kvsResult.pins.map(async (entry): Promise<BridgeIssue | null> => {
        const pin = entry.pin;
        try {
          const brief = await fetchIssueBrief(pin.issueKey, 'user');
          if (!brief) {
            return null;
          }
          const acks: BridgeIssue['page']['acks'] = {};
          const idsToCheck = [...new Set([brief.assigneeAccountId, viewerAccountId].filter((id): id is string => Boolean(id)))];
          for (const accountId of idsToCheck) {
            const ack = await readAcknowledgement(pin.issueId, pageId, accountId);
            if (ack) {
              acks[accountId] = { version: ack.acknowledgedVersion, at: ack.acknowledgedAt };
            }
          }
          return {
            issueId: pin.issueId,
            issueKey: pin.issueKey,
            summary: brief.summary,
            statusName: brief.statusName,
            statusCategory: 'indeterminate',
            assigneeAccountId: brief.assigneeAccountId,
            assigneeName: brief.assigneeName,
            page: { pinnedVersion: pin.pinnedVersion, acks },
          };
        } catch {
          return null;
        }
      }));
      pinned = recovered.filter((item): item is BridgeIssue => item !== null);
    }
  }

  const behindCandidates = pinned.filter((issue) => current.version > issue.page.pinnedVersion);

  const verifiedBehind = await Promise.all(
      behindCandidates.map(async (issue) => {
        try {
          const links = await fetchRemoteLinks(issue.issueKey, 'user');
          const stillLinked = extractConfluencePages(links).some((page) => page.pageId === pageId);
          if (!stillLinked) {
            console.log(`SpecPin pruning unlinked pin ${issue.issueKey} from page ${pageId}`);
            await deletePin(issue.issueId, pageId).catch(() => {});
            return null;
          }
          return issue;
        } catch {
          return issue;
        }
      }),
  );

  const behind = verifiedBehind.filter((issue): issue is BridgeIssue => issue !== null);
  console.info(`SpecPin byline page ${pageId} v${current.version} pinned=${pinned.length} behind=${behind.length} truncated=${indexScanTruncated}`);

  const lookups = behind.map((issue) => {
    if (!isUnfinishedTrackedStatus(normalizeStatusCategory(issue.statusCategory))) {
      return null;
    }
    const assigneeAck = issue.assigneeAccountId ? issue.page.acks[issue.assigneeAccountId] : undefined;
    const viewerAck = viewerAccountId ? issue.page.acks[viewerAccountId] : undefined;
    const anyAck = Object.values(issue.page.acks).find((candidate) => candidate.version >= current.version);
    const ack = (assigneeAck && assigneeAck.version >= current.version)
        ? assigneeAck
        : (viewerAck && viewerAck.version >= current.version)
            ? viewerAck
            : anyAck;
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
  console.info(`SpecPin nudge requested for page ${pageId}`);
  const drift = await loadPageDrift(pageId);
  const notified: string[] = [];
  const skipped: string[] = [];
  const alreadyHandled: string[] = [];
  const failures: NudgeResponse['failures'] = [];

  await Promise.all(
      drift.affected.map(async (item) => {
        if (item.acknowledged || !item.assigneeAccountId) {
          skipped.push(item.issueKey);
          return;
        }

        let claimed = false;
        try {
          claimed = await claimNudge(pageId, item.issueId, item.currentVersion, item.assigneeAccountId);
          if (!claimed) {
            alreadyHandled.push(item.issueKey);
            return;
          }

          const versionLabel = item.versionsBehind === 1 ? '1 version' : `${item.versionsBehind} versions`;
          const message = [
            `"${drift.pageTitle}" changed after ${item.issueKey} started.`,
            `The work is still pinned to v${item.pinnedVersion}. The page is now v${item.currentVersion} (${versionLabel} behind).`,
            'Open the work item and review the specification before continuing.',
          ].join(' ');

          await notifyAccount(item.issueKey, item.assigneeAccountId, message);
          notified.push(item.issueKey);
        } catch (error) {
          const isProductErr = error instanceof ProductRequestError;
          const status = isProductErr ? error.status : undefined;
          const shouldRelease =
              (status !== undefined && status >= 400 && status < 500 && status !== 408) ||
              (error instanceof Error && error.name === 'AbortError');

          if (claimed && shouldRelease) {
            await releaseNudgeClaim(pageId, item.issueId, item.currentVersion, item.assigneeAccountId).catch(() => {});
          }
          failures.push({
            issueKey: item.issueKey,
            reason: error instanceof Error ? error.message : 'Jira did not send the notification.',
          });
        }
      }),
  );

  console.info(`SpecPin nudged ${notified.length} assignee(s) for page ${pageId} (failures=${failures.length})`);
  return { notified, skipped, alreadyHandled, failures };
}
